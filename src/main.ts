import './style.css';
import { BoxGeometry, Mesh, MeshLambertMaterial } from 'three';
import { measure } from './core/measure';
import { Hud } from './viewer/hud';
import { Ocean } from './viewer/ocean';
import { OrbitCamera } from './viewer/orbit';
import { Stage } from './viewer/stage';

const app = document.querySelector<HTMLDivElement>('#app')!;
const stage = new Stage(app);
const hud = new Hud(app, stage);

const box = new Mesh(new BoxGeometry(4, 4, 12), new MeshLambertMaterial({ color: '#7a4b2a', flatShading: true }));
stage.scene.add(box);
hud.stats.setFocus('Objeto', measure(box));

const ocean = new Ocean();
stage.scene.add(ocean);
stage.onUpdate((_dt, time) => ocean.update(time));

const orbit = new OrbitCamera(stage.camera, stage.canvas);
orbit.frame(box);
stage.onUpdate(() => orbit.update());

stage.start();
