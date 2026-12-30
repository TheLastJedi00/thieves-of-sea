import { Mesh, Ray, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { leapReach } from '../player/leap-reach';
import { overlaps, PLAYER_HEIGHT, shipSpace, STEP_HEIGHT, supportAt, type Vec3 } from '../player/nav';
import { createPlayer, stepPlayer, STEP_TIME, type PlayerInput } from '../player/player';
import { reachable } from '../player/reach';
import { HullShape } from './hull-shape';
import { SHIPS, buildShip } from './index';
import { ShipLayout } from './layout';
import { shipNav } from './nav';

/** Partes da suíte: até onde se chega, os saltos, a volta e o piso, e as caminhadas longas. */
type NavPart = 'reach' | 'leap' | 'back' | 'walk';

/**
 * Circulação e altura do piso de um navio. Um arquivo de teste por navio, e por parte nos grandes,
 * para rodarem em paralelo. Sem `part`, roda tudo. `share` fica com um a cada `of` pontos de partida.
 */
export function describeNav(id: string, part?: NavPart, share = { index: 0, of: 1 }): void {
  const test = (of: NavPart, name: string, run: () => void, timeout?: number) => {
    if (part === undefined || part === of) it(name, run, timeout);
  };
  const config = SHIPS.find((c) => c.id === id)!;
  describe(`Mapa de navegação: ${config.name}`, () => {
    const shape = new HullShape(config);
    const layout = new ShipLayout(config, shape);
    const nav = shipNav(config, shape, layout);
    const ship = buildShip(config);
    const at = (name: string) => ship.getObjectByName(name)!.position;
    const deck = at('deck');
    const start = { x: layout.capstan.position.x + layout.capstan.reach + 0.4, y: layout.capstan.position.y, z: layout.capstan.position.z };
    const places: [string, Vector3][] = ['helm', 'captain_cabin', 'hold', ...(config.interior.forecastle ? ['forecastle', 'upper_cabin'] : [])].map((n) => [n, at(n)]);
    config.castles.forEach((c, i) => {
      const s = c.from === 0 ? c.to - 0.6 / shape.length : c.from + 0.6 / shape.length;
      const x = layout.gaps.find((g) => g.castle === i)!;
      places.push([`castelo ${i}`, new Vector3((x.x0 + x.x1) / 2, shape.mainDeckY(s) + c.height, shape.z(s))]);
    });

    test('reach', 'do convés se chega andando a todos os cômodos e conveses', () => {
      const reach = reachable(nav, start);
      expect(reach.has(deck.x, deck.y, deck.z, 1.5), 'convés').toBe(true);
      for (const [name, p] of places) expect(reach.has(p.x, p.y, p.z, 0.4), name).toBe(true);
    }, 60000);

    test('reach', 'sala e porão se ligam por dentro, e o canto da escada dá na porta da sala', () => {
      // Sem a outra rota, que esconderia uma ligação bloqueada.
      const without = (...ids: string[]) => ({ ...nav, ramps: nav.ramps.filter((r) => !ids.includes(r.id)) });
      const { hole } = (layout.passage ?? layout.cabinStair)!;
      const z = hole.z1 + 0.3;
      const inside = without('companionway');
      const top = layout.passage
        ? { x: (hole.x0 + hole.x1) / 2, y: layout.cabinFloorY(0.5 - z / shape.length), z }
        : at('captain_cabin');
      const hold = at('hold');
      expect(reachable(inside, top, 0.2).has(hold.x, hold.y, hold.z, 0.4), 'da sala ao porão').toBe(true);
      expect(reachable(inside, hold, 0.2).has(top.x, top.y, top.z, 0.4), 'do porão à sala').toBe(true);
      expect(reachable(without('passage', 'cabin_stair'), top, 0.2).has(start.x, start.y, start.z, 0.4), 'da escada interna à porta').toBe(true);
    }, 60000);

    test('reach', 'toda escada se sobe e se desce em linha reta, sem nada no caminho', () => {
      for (const ramp of nav.ramps) {
        const alongX = ramp.axis === 'x';
        const [low, high] = [Math.min(ramp.from, ramp.to), Math.max(ramp.from, ramp.to)];
        const up = Math.sign(ramp.to - ramp.from);
        const [min, max] = alongX ? [ramp.x0, ramp.x1] : [ramp.z0, ramp.z1];
        // Um corpo adiante das pontas, no meio da largura.
        const end = (positive: boolean, y: number) => {
          const d = positive ? max + 0.3 : min - 0.3;
          return alongX ? { x: d, y, z: (ramp.z0 + ramp.z1) / 2 } : { x: (ramp.x0 + ramp.x1) / 2, y, z: d };
        };
        const [foot, top] = [end(up < 0, low), end(up > 0, high)];
        for (const [from, to, way] of [[foot, top, 'subindo'], [top, foot, 'descendo']] as const) {
          let player = createPlayer(from.x, from.y, from.z, Math.atan2(from.x - to.x, from.z - to.z));
          let nearest = Infinity;
          for (let i = 0; i < 240; i++) {
            player = stepPlayer(player, { moveX: 0, moveY: 1 }, nav);
            if (Math.abs(player.y - to.y) < 0.35) nearest = Math.min(nearest, Math.hypot(player.x - to.x, player.z - to.z));
          }
          expect(nearest, `${ramp.id} ${way}`).toBeLessThan(0.15);
        }
      }
    });

    test('leap', 'correndo e saltando, de todo lugar se volta ao convés, e só se pousa onde o corpo cabe', () => {
      const { traps, problems, count, leapt } = leapReach(nav, start);
      expect(problems).toEqual([]);
      expect(traps).toEqual([]);
      expect(count).toBeGreaterThan(400);
      expect(leapt, 'lugares a que só se chega saltando').toBeGreaterThan(0);
    }, 60000);

    test('leap', 'nada que gira, recua ou não tem topo serve de apoio', () => {
      const moving = [layout.capstan.position, ...layout.guns.map(({ side, hullX, z, y, scale }) => new Vector3(side * (hullX - 0.55 * scale), y, z)), new Vector3(0, shape.deckY(config.helm.s), shape.z(config.helm.s) - 0.2)];
      for (const { x, y, z } of moving) expect(supportAt(nav, x, z, y + 2, 0)?.kind).not.toBe('block');
    });

    const mine = (i: number) => i % share.of === share.index;

    test('back', 'de cada cômodo e convés se volta ao convés principal', () => {
      for (const [name, p] of places.filter((_, i) => mine(i))) expect(reachable(nav, p, 0.25).has(start.x, start.y, start.z, 0.4), name).toBe(true);
    }, 120000);

    if (share.index === 0) test('back', 'nem caindo das bordas se sai do navio', () => {
      expect(reachable(nav, start, 0.2, { allowFall: true }).leaks).toEqual([]);
    }, 60000);

    test('walk', 'andando, correndo e saltando sem rumo, não atravessa parede nem teto, não sai do casco nem fica preso', () => {
      const random = (seed: number) => () => {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        return seed / 2 ** 32;
      };
      const minutes = 2;
      const standing = (p: Vec3) => Math.abs((supportAt(nav, p.x, p.z, p.y, 0.05)?.y ?? -Infinity) - p.y) < 0.05;
      places.forEach(([name, p], seed) => {
        if (!mine(seed)) return;
        const next = random(seed + 1);
        let player = createPlayer(p.x, p.y, p.z);
        let input: PlayerInput = { moveX: 0, moveY: 1 };
        const cells = new Set<string>();
        for (let i = 0; i < (minutes * 60) / STEP_TIME; i++) {
          if (i % 45 === 0) {
            player = { ...player, yaw: player.yaw + (next() - 0.5) * 2.5 };
            input = { moveX: next() * 1.2 - 0.6, moveY: next() < 0.9 ? 1 : -1, run: next() < 0.5, jump: false };
          }
          // Na segunda metade, também salta.
          const leaps = i > (minutes * 30) / STEP_TIME;
          if (leaps && i % 45 === 10) input = { ...input, jump: true };
          const before = player;
          player = stepPlayer(player, input, nav);
          if (!nav.rail!.holds(player.x, player.y, player.z)) {
            // Por cima da borda, está no mundo: recomeça de onde partiu.
            // Junto da quina de um castelo, a do convés principal.
            const brim = Math.min(nav.rail!.brim(player.x, player.z), shape.mainDeckY(shape.sAtZ(player.z, player.y)) + config.hull.bulwark);
            if (!leaps || player.y < brim - STEP_HEIGHT - 0.01) throw new Error(`saiu do navio sem saltar a borda, de ${JSON.stringify(before)}`);
            player = createPlayer(p.x, p.y, p.z);
            continue;
          }
          cells.add(`${Math.floor(player.x)},${Math.floor(player.y)},${Math.floor(player.z)}`);
          const where = `${name}, passo ${i}: (${player.x.toFixed(2)}, ${player.y.toFixed(2)}, ${player.z.toFixed(2)})`;
          // `expect` a cada passo seria o mais lento do teste.
          if (player.grounded && overlaps(nav, player.x, player.z, player.y)) throw new Error(`dentro de uma parede em ${where}`);
          if (shipSpace(nav).ceilingAt(player.x, player.z, player.y, STEP_HEIGHT) < player.y + PLAYER_HEIGHT - 1e-3) throw new Error(`cabeça no teto em ${where}`);
          if (shipSpace(nav).crosses(before, player)) throw new Error(`do outro lado de uma parede em ${where}`);
          if (player.y - before.y > 2 * STEP_HEIGHT) throw new Error(`altura que salta em ${where}`);
          const s = shape.sAtZ(player.z, player.y);
          // Num salto junto de um castelo, acima da borda do convés principal, vale a largura dela.
          const y = shape.underCastle(s) ? player.y : Math.min(player.y, shape.mainDeckY(s) + config.hull.bulwark);
          if (s < -0.001 || s > 1.001 || Math.abs(player.x) > shape.halfWidthAt(Math.min(Math.max(s, 0), 1), y)) throw new Error(`fora do casco em ${where}`);
        }
        expect(cells.size, `${name}: metros quadrados visitados`).toBeGreaterThan(10);
        // Apoiado em quinas ou no meio de uma queda não há piso sob o pé: precisa sair dali andando.
        for (let a = 0; a < 16 && !standing(player); a++) {
          let walker = { ...player, yaw: (a * Math.PI) / 8 };
          for (let i = 0; i < 120; i++) walker = stepPlayer(walker, { moveX: 0, moveY: 1 }, nav);
          if (standing(walker)) player = walker;
        }
        expect(reachable(nav, player, 0.25).has(start.x, start.y, start.z, 0.4), `${name}: volta ao convés de (${player.x.toFixed(2)}, ${player.y.toFixed(2)}, ${player.z.toFixed(2)})`).toBe(true);
      });
    }, 120000);

    if (share.index === 0) test('back', 'a altura do mapa é a do piso desenhado', () => {
      const position = (ship.getObjectByName('hull') as Mesh).geometry.getAttribute('position');
      const point = (i: number) => new Vector3().fromBufferAttribute(position, i);
      const triangles = Array.from({ length: position.count / 3 }, (_, t) => [point(3 * t), point(3 * t + 1), point(3 * t + 2)]);
      const reach = reachable(nav, start, 0.35);
      const hit = new Vector3();
      let checked = 0;
      reach.positions.forEach((p, i) => {
        if (i % 5 !== 0) return;
        const support = supportAt(nav, p.x, p.z, p.y, 0.05)!;
        if (support.kind === 'block') return;
        // A abertura do convés é um pouco mais larga que a escada: ali o corpo já toca a zanca.
        const rect = nav.ramps.find((r) => support.kind === 'ramp' && r.id === support.id);
        if (rect && Math.min(p.x - rect.x0, rect.x1 - p.x) < 0.08) return;
        // Bem na borda do nível de cima, o raio desce pela aresta entre as duas peças.
        if (rect && Math.min(p.z - rect.z0, rect.z1 - p.z) < 0.01) return;
        const ray = new Ray(new Vector3(p.x, p.y + 0.4, p.z), new Vector3(0, -1, 0));
        const tolerance = support.kind === 'ramp' ? 0.26 : 0.05;
        const gaps = triangles.flatMap(([a, b, c]) =>
          Math.min(a.x, b.x, c.x) > p.x || Math.max(a.x, b.x, c.x) < p.x || Math.min(a.z, b.z, c.z) > p.z || Math.max(a.z, b.z, c.z) < p.z
            ? []
            : ray.intersectTriangle(a, b, c, false, hit) ? [Math.abs(hit.y - p.y)] : [],
        );
        expect(Math.min(...gaps), `${support.id} em (${p.x.toFixed(2)}, ${p.y.toFixed(2)}, ${p.z.toFixed(2)})`).toBeLessThanOrEqual(tolerance);
        checked++;
      });
      expect(checked).toBeGreaterThan(50);
    }, 60000);
  });
}
