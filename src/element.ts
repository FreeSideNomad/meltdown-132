import { createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { reportEvents } from './bridge';
import type { Skin } from './contracts';
import { createGameStore, type GameStore, type Status } from './store/store';
import { Game, type Controls } from './ui/Game';

const HOST_CSS = ':host{display:block;width:100%;aspect-ratio:4/5;contain:content}:host([hidden]){display:none}';
const toSkin = (v: string | null): Skin => (v === 'wire' ? 'wire' : 'glaze');
const toControls = (v: string | null): Controls => (v === 'keyboard' || v === 'none' ? v : 'all');
// Lets the module be imported during server rendering, where there is no DOM.
const Base = (typeof HTMLElement === 'undefined' ? class {} : HTMLElement) as typeof HTMLElement;

export class MeltdownGame extends Base {
  static observedAttributes = ['skin', 'start-level', 'controls'];
  #store?: GameStore;
  #root?: Root;
  #mount?: HTMLDivElement;
  #started = false;

  get #game(): GameStore {
    if (!this.#store) {
      this.#store = createGameStore({ skin: toSkin(this.getAttribute('skin')), startLevel: Number(this.getAttribute('start-level')), storageKey: this.getAttribute('storage-key') ?? undefined });
      reportEvents(this.#store, (name, detail) => this.dispatchEvent(new CustomEvent(`meltdown-${name}`, { detail, bubbles: true, composed: true })));
    }
    return this.#store;
  }

  connectedCallback() {
    if (this.#root) return; // moved within the page
    if (!this.#mount) {
      const shadow = this.attachShadow({ mode: 'open' }), style = document.createElement('style');
      style.textContent = HOST_CSS;
      this.#mount = document.createElement('div');
      this.#mount.style.cssText = 'width:100%;height:100%';
      shadow.append(style, this.#mount);
    }
    this.#root = createRoot(this.#mount);
    this.#render();
    if (this.hasAttribute('autostart') && !this.#started) this.start();
  }

  disconnectedCallback() {
    // Moving an element removes and re-adds it in one go, so wait before tearing down.
    queueMicrotask(() => {
      if (this.isConnected) return;
      this.#store?.getState().pause();
      this.#root?.unmount();
      this.#root = undefined;
    });
  }

  attributeChangedCallback(name: string, _old: string | null, value: string | null) {
    if (!this.#store) return;
    if (name === 'skin') this.skin = toSkin(value);
    if (name === 'start-level') this.#store.getState().setStartLevel(Number(value));
    if (name === 'controls') this.#render();
  }

  #render() { this.#root?.render(createElement(Game, { store: this.#game, controls: toControls(this.getAttribute('controls')) })); }

  start() { this.#started = true; this.#game.getState().start(); }
  pause() { this.#game.getState().pause(); }
  resume() { this.#game.getState().resume(); }
  reset() { this.#game.getState().reset(); }

  /** Gives the game the keyboard. */
  override focus(options?: FocusOptions) { this.#mount?.querySelector<HTMLElement>('.mlt')?.focus({ preventScroll: true, ...options }); }

  get skin(): Skin { return this.#game.getState().skin; }
  set skin(v: Skin) { this.#game.getState().setSkin(toSkin(v)); }
  /** null: no soundtrack attached, so no button. An add-on sets this to false to offer one. */
  get music(): boolean | null { return this.#game.getState().music; }
  set music(v: boolean | null) { this.#game.getState().setMusic(v); }
  get score(): number { return this.#game.getState().score; }
  get level(): number { return this.#game.getState().level; }
  get lines(): number { return this.#game.getState().lines; }
  get state(): Status { return this.#game.getState().status; }
}

if (typeof customElements !== 'undefined' && !customElements.get('meltdown-game')) customElements.define('meltdown-game', MeltdownGame);

declare global { interface HTMLElementTagNameMap { 'meltdown-game': MeltdownGame } }
export type { MeltdownEvents } from './bridge';
