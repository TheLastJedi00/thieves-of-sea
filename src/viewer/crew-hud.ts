import { Vector3, type PerspectiveCamera } from 'three';
import type { NameTag } from '../crew/names';
import { addNotice, settleNotices, type Notice } from '../crew/notices';

/** Nomes sobre as cabeças e avisos do que aconteceu às pessoas, em HTML sobre o canvas. */
export class CrewHud {
  readonly root = document.createElement('div');
  private readonly tags = new Map<number, HTMLElement>();
  private readonly feed = document.createElement('div');
  private notices: readonly Notice[] = [];
  private written: readonly Notice[] = [];
  private readonly point = new Vector3();

  constructor(container: HTMLElement) {
    this.root.className = 'crew-hud';
    this.feed.className = 'notices';
    this.feed.setAttribute('role', 'log');
    this.feed.setAttribute('aria-live', 'polite');
    this.root.append(this.feed);
    container.append(this.root);
  }

  announce(text: string, t: number): void {
    this.notices = addNotice(this.notices, text, t);
  }

  update(tags: readonly NameTag[], camera: PerspectiveCamera, t: number): void {
    for (const [seat, element] of this.tags) {
      if (tags.some((tag) => tag.seat === seat)) continue;
      element.remove();
      this.tags.delete(seat);
    }
    camera.updateMatrixWorld();
    for (const { seat, name, crewmate, at } of tags) {
      let element = this.tags.get(seat);
      if (!element) {
        element = document.createElement('div');
        this.tags.set(seat, element);
        this.root.append(element);
      }
      element.className = crewmate ? 'name-tag crewmate' : 'name-tag';
      if (element.textContent !== name) element.textContent = name;
      const { x, y, z } = this.point.set(at.x, at.y, at.z).project(camera);
      const seen = z < 1 && Math.abs(x) < 1.1 && Math.abs(y) < 1.1;
      element.hidden = !seen;
      if (seen) element.style.transform = `translate(${((x + 1) * 50).toFixed(2)}vw, ${((1 - y) * 50).toFixed(2)}vh) translate(-50%, -100%)`;
    }
    this.notices = settleNotices(this.notices, t);
    if (this.notices === this.written) return;
    this.written = this.notices;
    this.feed.replaceChildren(
      ...this.notices.map(({ text }) => {
        const line = document.createElement('p');
        line.textContent = text;
        return line;
      }),
    );
  }
}
