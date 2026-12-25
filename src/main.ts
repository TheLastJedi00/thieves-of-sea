import './style.css';
import { BoxGeometry, Mesh, MeshLambertMaterial, type Object3D } from 'three';
import { Hud } from './viewer/hud';
import { Ocean } from './viewer/ocean';
import { OrbitCamera } from './viewer/orbit';
import { Showcase } from './viewer/showcase';
import { Stage } from './viewer/stage';

const app = document.querySelector<HTMLDivElement>('#app')!;
const stage = new Stage(app);
const hud = new Hud(app, stage);
const orbit = new OrbitCamera(stage.camera, stage.canvas);
const showcase = new Showcase(stage, orbit, hud);

const ocean = new Ocean();
stage.scene.add(ocean);
stage.onUpdate((_dt, time) => ocean.update(time));
stage.onUpdate(() => orbit.update());

// Placeholder até os modelos dos navios existirem: caixas com o porte de cada um.
const material = new MeshLambertMaterial({ color: '#7a4b2a', flatShading: true });
const placeholders: Record<string, { label: string; create: () => Object3D }> = {
  sloop: { label: 'Chalupa', create: () => new Mesh(new BoxGeometry(4, 3, 12), material) },
  brigantine: { label: 'Bergantim', create: () => new Mesh(new BoxGeometry(6, 4, 22), material) },
  galleon: { label: 'Galeão', create: () => new Mesh(new BoxGeometry(9, 6, 34), material) },
};

hud.createSelector(
  Object.entries(placeholders).map(([id, { label }]) => ({ id, label })),
  (id) => showcase.show(placeholders[id].create(), placeholders[id].label),
);

stage.start();
