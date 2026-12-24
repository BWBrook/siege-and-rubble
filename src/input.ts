import { clamp } from "./ballistics";
import { WEAPONS, type WeaponId } from "./config";
import { AimDrag, PullDrag } from "./drag";
import type { Match } from "./match";

const CANCEL_PULL = 0.05; // letting go below this puts the shot back
const KEY_PULL_TIME = 1.6; // seconds of holding Space for full power
const SCROLL_PER_NOTCH = 20; // pixels of scrolling for half a degree of tilt

export interface InputTargets {
  canvas: HTMLElement;
  power: HTMLElement;
  /** How far the power handle can travel, in pixels. */
  travel(): number;
  match(): Match;
  panelOpen(): boolean;
  /** Any press on the scene or the controls. */
  onTouch(): void;
  fire(): void;
  explainPull(): void;
  chooseWeapon(id: WeaponId): void;
  toggleLook(): void;
}

/**
 * Mouse, touch and keyboard control.
 *
 * Aiming and power are separate drags in separate places, so neither can upset
 * the other. A press counts even while the last shot is settling, and takes
 * hold as soon as the turn starts.
 */
export class Input {
  private aimDrag: AimDrag | null = null;
  private pullDrag: PullDrag | null = null;
  private readonly held = new Set<string>();
  private scrolled = 0;

  constructor(private readonly on: InputTargets) {
    const { canvas, power } = on;
    canvas.addEventListener("pointerdown", (e) => {
      if (on.panelOpen() || this.aimDrag || e.button !== 0) return;
      this.press(canvas, e);
      this.aimDrag = new AimDrag(e.pointerId, e.clientX, e.clientY);
      canvas.classList.add("dragging");
    });
    power.addEventListener("pointerdown", (e) => {
      if (on.panelOpen() || this.pullDrag || e.button !== 0) return;
      this.press(power, e);
      this.held.delete(" ");
      this.pullDrag = new PullDrag(e.pointerId, e.clientY, on.travel(), innerHeight);
      power.classList.add("pulling");
    });
    // These listen on the window, so that a drag carries on over anything.
    addEventListener("pointermove", (e) => {
      // No button is down, so the release happened somewhere we could not see it.
      if (e.pointerType === "mouse" && !(e.buttons & 1)) this.letGo(e);
      if (this.aimDrag?.pointerId === e.pointerId) this.aimDrag.moveTo(e.clientX, e.clientY);
      if (this.pullDrag?.pointerId === e.pointerId) this.pullDrag.moveTo(e.clientY);
    });
    addEventListener("pointerup", (e) => {
      if (this.aimDrag?.pointerId === e.pointerId) this.aimDrag.moveTo(e.clientX, e.clientY);
      if (this.pullDrag?.pointerId === e.pointerId) this.pullDrag.moveTo(e.clientY);
      this.letGo(e);
    });
    addEventListener("pointercancel", (e) => {
      if (this.aimDrag?.pointerId === e.pointerId) this.endAim();
      if (this.pullDrag?.pointerId === e.pointerId) this.cancelPull();
    });
    for (const el of [canvas, power]) el.addEventListener("dragstart", (e) => e.preventDefault());
    canvas.addEventListener("wheel", (e) => this.scroll(e), { passive: false });
    addEventListener("keydown", (e) => this.keyDown(e));
    addEventListener("keyup", (e) => {
      if (this.held.delete(e.key) && e.key === " " && this.canAim()) this.release();
    });
    // Key releases are lost once focus goes, so let go of the keys. A drag
    // carries on, because its release still arrives.
    addEventListener("blur", () => {
      if (this.held.has(" ") && !this.pullDrag) this.match.setAim({ pull: 0 });
      this.held.clear();
    });
  }

  private get match() {
    return this.on.match();
  }
  private canAim() {
    return this.match.phase === "aiming" && !this.on.panelOpen();
  }

  /** Bring the aim up to date. Call once a frame. */
  update(dt: number) {
    if (!this.canAim()) return;
    const { aim, weapon } = this.match;
    const { min, max } = WEAPONS[weapon].tilt;
    if (this.aimDrag) this.match.setAim(this.aimDrag.aimFrom(aim, max - min));
    if (this.pullDrag) this.match.setAim({ pull: this.pullDrag.pull });

    const axis = (minus: string, plus: string) => Number(this.held.has(plus)) - Number(this.held.has(minus));
    const turn = axis("ArrowLeft", "ArrowRight") * 8 * dt;
    const tilt = axis("ArrowDown", "ArrowUp") * 8 * dt;
    if (turn || tilt) this.match.setAim({ turn: aim.turn + turn, tilt: aim.tilt + tilt });
    if (this.held.has(" ")) this.match.setAim({ pull: aim.pull + dt / KEY_PULL_TIME });
  }

  /** Forget keys and drags that belonged to the turn just finished. */
  endTurn() {
    this.held.clear();
  }

  private press(el: HTMLElement, e: PointerEvent) {
    this.on.onTouch();
    el.setPointerCapture(e.pointerId);
  }

  private endAim() {
    this.aimDrag = null;
    this.on.canvas.classList.remove("dragging");
  }

  private endPull() {
    this.pullDrag = null;
    this.on.power.classList.remove("pulling");
  }

  private cancelPull() {
    this.endPull();
    this.held.delete(" ");
    this.match.setAim({ pull: 0 });
  }

  private letGo({ pointerId }: PointerEvent) {
    this.update(0);
    if (this.aimDrag?.pointerId === pointerId) this.endAim();
    if (this.pullDrag?.pointerId !== pointerId) return;
    const { pulled } = this.pullDrag;
    this.endPull();
    if (!this.canAim()) return;
    if (pulled) this.release();
    else this.on.explainPull();
  }

  private release() {
    if (this.match.aim.pull < CANCEL_PULL) this.match.setAim({ pull: 0 });
    else this.on.fire();
  }

  /**
   * A mouse wheel sends a few large steps and a trackpad many tiny ones, so add
   * them up and move half a degree at a time.
   */
  private scroll(e: WheelEvent) {
    e.preventDefault();
    // Ignored during a drag, when a finger resting on the mouse can scroll it.
    if (!this.canAim() || this.aimDrag || this.pullDrag) return;
    this.scrolled += clamp(e.deltaY, -SCROLL_PER_NOTCH, SCROLL_PER_NOTCH);
    const notches = Math.trunc(this.scrolled / SCROLL_PER_NOTCH);
    this.scrolled -= notches * SCROLL_PER_NOTCH;
    if (notches) this.match.setAim({ tilt: this.match.aim.tilt - notches * 0.5 });
  }

  private keyDown(e: KeyboardEvent) {
    if (this.on.panelOpen()) return;
    if (e.key === "Escape") return this.cancelPull();
    if (!this.canAim() || e.metaKey || e.ctrlKey || e.altKey) return;
    // Leave Space to a button that has focus.
    if (e.key === " " && (e.target as Element).closest?.("button")) return;
    if (e.key === " " || e.key.startsWith("Arrow")) e.preventDefault();
    if (e.repeat) return;
    if (e.key === "1") this.on.chooseWeapon("crossbow");
    if (e.key === "2") this.on.chooseWeapon("catapult");
    if (e.key.toLowerCase() === "v") this.on.toggleLook();
    if ((e.key === " " && !this.pullDrag) || e.key.startsWith("Arrow")) {
      this.on.onTouch();
      this.held.add(e.key);
    }
  }
}
