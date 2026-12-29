import type { ShipPlace } from '../sea/ship-motion';
import type { AnimalGroup } from './animals';
import type { Bluff, Valley } from './cliffs';
import type { RegionId } from './map';
import { CRAGS } from './islands/crags';
import { EMBERS } from './islands/embers';
import { MIDDLE } from './islands/middle';
import { PALMS } from './islands/palms';
import type { Needle } from './needles';
import type { PieceData } from './pieces';
import type { Arch } from './pieces/arch';
import type { Walkway } from './pieces/walkway';
import type { PlantPatch, PlantSpot } from './plants';
import type { CinderColor, SoilKind } from './soil';

/** Posto avançado, grande, média e pequena. */
export type IslandKind = 'outpost' | 'large' | 'medium' | 'small';

/** Ponto em metros, a partir do centro da ilha. */
export type Point = readonly [x: number, z: number];

/** Elipse no chão. */
export interface Area {
  /** Centro, a partir do centro da ilha. */
  readonly x: number;
  readonly z: number;
  /** Meio comprimento no eixo do rumo `turn`. */
  readonly radius: number;
  /** Meia largura; sem ela, é redonda. */
  readonly across?: number;
  /** Rumo do eixo, em graus de bússola. */
  readonly turn?: number;
}

/**
 * Forma de relevo. Onde duas se cruzam, vale a mais alta. `crater` e `lagoon` são cavadas depois, até a
 * altura delas.
 */
export interface Form extends Area {
  readonly kind: 'hill' | 'cone' | 'crater' | 'plateau' | 'ridge' | 'spire' | 'lagoon';
  /** Altura do topo, ou do fundo nas cavadas, em metros acima do mar. */
  readonly height: number;
  /** Parte plana no meio, de 0 a 1 do raio. Dela até a beira, a forma desce. */
  readonly top?: number;
}

/**
 * Retângulo plano, com corte e aterro em volta. `turn` é o rumo para onde ele olha: `depth` vai nesse
 * eixo e `width`, no outro.
 */
export interface Plaza {
  /** Centro, a partir do centro da ilha. */
  readonly x: number;
  readonly z: number;
  /** Em graus de bússola. */
  readonly turn: number;
  readonly width: number;
  readonly depth: number;
  /** Acima do mar. */
  readonly height: number;
  /** Quanto o corte sobe por metro; sem ele, 0,4. Com mais, cabe um paredão perto dela. */
  readonly bank?: number;
}

/**
 * Escavação ao longo de um caminho: rio, trilha rebaixada, entrada de porto ou, com um ponto só, bacia.
 * Só tira terreno, nunca põe, e a costa fica em zero: água que liga ao mar está no contorno da ilha. Em
 * terra, a que tem algum ponto no mar para numa rampa que sai da água.
 */
export interface Channel {
  /** Cada ponto com a altura do fundo ali. */
  readonly path: readonly (readonly [x: number, z: number, floor: number])[];
  /** Largura do fundo plano. */
  readonly width: number;
  /** Quanto o barranco sobe por metro; sem ele, 1. */
  readonly bank?: number;
  /** Ladeira: o piso sobe por igual ao longo do caminho todo. Sem isto, cada ponto é um patamar redondo na altura dele. */
  readonly ramp?: boolean;
}

/** Caminho a pé: sem rugosidade, e nada nasce nele. */
export interface Trail {
  readonly path: readonly Point[];
  readonly width: number;
}

/** Caminho da água ao alto, que se faz andando: o traçado que a suíte percorre e que os marcos de pedra seguem. */
export interface Climb {
  readonly path: readonly Point[];
}

/** Solo escrito à mão, por cima do que sai do relevo. Vale a última mancha da lista. */
export interface SoilPatch extends Area {
  readonly kind: SoilKind;
  /** Só na classe `lava`, de 0 a 1. */
  readonly heat?: number;
  /** Só na classe `cinder`: a cor, que sem ela é a da cinza, e o tom, de -4 a 3. */
  readonly cinder?: CinderColor;
  readonly tone?: number;
  /** Só acima desta altura, em metros: deixa a praia como está. */
  readonly above?: number;
}

/** Onde o navio para e com que rumo chega, como está escrito nos dados. O porto inteiro é `harborOf`. */
export interface Berth {
  /** A partir do centro da ilha. */
  readonly x: number;
  readonly z: number;
  /** Em graus de bússola. */
  readonly heading: number;
}

/** Tipo de um ponto de achado. */
export type FindKind = 'beach' | 'grotto' | 'ruin' | 'wreck' | 'landmark';

/** Ponto de achado, como está escrito nos dados. */
export interface FindData {
  /** Vem depois do id da ilha: `gruta.1`. Nunca muda depois de publicado, porque o progresso é gravado com ele. */
  readonly id: string;
  readonly kind: FindKind;
  /** A partir do centro da ilha. */
  readonly x: number;
  readonly z: number;
  /** Altura no mundo; sem ela, a do terreno. */
  readonly y?: number;
  /** Em graus de bússola. */
  readonly heading: number;
}

/** Contorno extra: rochedo ao lado, pilar de um arco. Fica dentro do raio da ilha, com o baixio dela. */
export interface Islet {
  /** Como a da ilha, também a partir do centro dela. */
  readonly coast: readonly Point[];
  readonly forms?: readonly Form[];
  readonly bluffs?: readonly Bluff[];
  /** Sem eles, os da ilha. */
  readonly rise?: number;
  readonly ground?: number;
}

/** Lava viva a céu aberto: linhas com largura, relativas ao centro da ilha; um ponto só faz um círculo. */
export interface LavaRun { readonly points: readonly (readonly [x: number, z: number])[]; readonly width: number }

/** Uma ilha, como está escrita no arquivo da sua região. */
export interface IslandData {
  /** Nunca muda depois de publicado: outros dados se referem a ele. */
  readonly id: string;
  readonly name: string;
  readonly kind: IslandKind;
  /** Centro no mapa, em metros. */
  readonly x: number;
  readonly z: number;
  /** Maior distância do centro à costa. */
  readonly radius: number;
  /** Ponto mais alto, acima do mar. */
  readonly height: number;
  /** Largura da faixa em que a terra sobe da água: larga nas praias, estreita nos paredões. */
  readonly rise: number;
  /** Altura do chão fora das formas de relevo. */
  readonly ground: number;
  /** Largura da água rasa em volta da costa. */
  readonly shoal: number;
  /** Polígono da costa, em sentido horário no mapa. */
  readonly coast: readonly Point[];
  readonly forms: readonly Form[];
  /** Até cinco contornos extras. Vale a maior altura entre todos. */
  readonly islets?: readonly Islet[];
  /** Maciços a prumo, por cima das formas e das escavações. */
  readonly bluffs?: readonly Bluff[];
  /** Vales em rampa que cortam os maciços. */
  readonly valleys?: readonly Valley[];
  /** Escadas talhadas e bancadas de passagem. */
  readonly walkways?: readonly Walkway[];
  /** Arcos de navio e a pé. */
  readonly arches?: readonly Arch[];
  /** O primeiro é o principal, e vai ao topo; os outros são atalhos. */
  readonly climbs?: readonly Climb[];
  /** Colunas de pedra, em `heightAt` e na colisão, e nunca no terreno desenhado. */
  readonly needles?: readonly Needle[];
  /** Sopros: fendas perto da costa em que a onda sai por cima da rocha. */
  readonly blowholes?: readonly Point[];
  /** Até onde a ilha é desenhada, em metros da costa, em qualquer clima; sem ele, manda a altura dela. */
  readonly reach?: number;
  /** Só nos postos avançados. */
  readonly berth?: Berth;
  /** Raiz do cais, na linha da água, de frente para o mar; sem ela, a costa à proa do navio atracado. */
  readonly quay?: Berth;
  /** Entrada do canal; sem ela, o mar aberto à popa do navio atracado. */
  readonly approach?: Berth;
  readonly plaza?: Plaza;
  /** Câmara do fogo de um farol, a partir do centro da ilha, com a altura no mundo. */
  readonly beacon?: { readonly x: number; readonly y: number; readonly z: number };
  readonly channels?: readonly Channel[];
  readonly trails?: readonly Trail[];
  readonly soils?: readonly SoilPatch[];
  readonly lava?: readonly LavaRun[];
  /** Fumarolas e bocas quentes, de onde sai vapor: a altura é a do terreno, ou a do mar em cima da água. */
  readonly vents?: readonly Point[];
  /** Grutas, ruínas e naufrágios. */
  readonly pieces?: readonly PieceData[];
  readonly finds?: readonly FindData[];
  /** Lugares de cavar, no terreno. O número de cada um é a ordem aqui: os novos vão no fim. */
  readonly digs?: readonly Point[];
  /** Plantas e pedras: manchas preenchidas com semente fixa e as postas à mão. */
  readonly plants?: { readonly patches?: readonly PlantPatch[]; readonly spots?: readonly PlantSpot[] };
  readonly animals?: readonly AnimalGroup[];
}

export interface Island extends IslandData {
  readonly region: RegionId;
}

const inRegion = (region: RegionId, islands: readonly IslandData[]): Island[] => islands.map((island) => ({ ...island, region }));

/** As 82 ilhas do mapa, na ordem do catálogo da spec 011. */
export const ISLANDS: readonly Island[] = [...inRegion('middle', MIDDLE), ...inRegion('palms', PALMS), ...inRegion('embers', EMBERS), ...inRegion('crags', CRAGS)];

/** Lugar de chegada do navio num posto avançado, no espaço do mar. */
export function berthOf({ x, z, berth }: Island): ShipPlace | null {
  return berth ? { x: x + berth.x, z: z + berth.z, heading: (berth.heading * Math.PI) / 180 } : null;
}
