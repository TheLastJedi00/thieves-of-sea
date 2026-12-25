import './style.css';
import { BoxGeometry, Mesh, MeshLambertMaterial } from 'three';
import { Hud } from './viewer/hud';
import { Stage } from './viewer/stage';

const app = document.querySelector<HTMLDivElement>('#app')!;
const stage = new Stage(app);
new Hud(app, stage);

const box = new Mesh(new BoxGeometry(4, 4, 12), new MeshLambertMaterial({ color: '#7a4b2a', flatShading: true }));
stage.scene.add(box);
stage.onUpdate((dt) => {
  box.rotation.y += dt * 0.3;
});

stage.start();
