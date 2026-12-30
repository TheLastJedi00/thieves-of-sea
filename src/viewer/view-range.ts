/**
 * Do ponto mais próximo ao mais distante que a câmera desenha, em metros: passa do fim da névoa em qualquer
 * clima. A precisão da profundidade depende do perto: a 2 km, superfícies a menos de 2,5 m se confundem.
 */
export const VIEW_RANGE = { near: 0.1, far: 6000 } as const;
