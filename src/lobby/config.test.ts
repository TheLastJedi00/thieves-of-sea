import { expect, it } from 'vitest';
import { readConfig } from './config';

const firebase = { projectId: 'demo-thieves', databaseURL: 'http://127.0.0.1:9000?ns=x', apiKey: 'demo', authDomain: 'demo.exemplo' };

it('lê a configuração do ambiente', () => {
  expect(readConfig({ VITE_FIREBASE_CONFIG: JSON.stringify(firebase), VITE_API_URL: 'http://localhost:3000' })).toEqual({ firebase, api: 'http://localhost:3000/' });
});

it('sem ela, ou com ela quebrada, o jogo em rede fica indisponível, sem erro', () => {
  const api = 'http://localhost:3000';
  for (const env of [{}, { VITE_FIREBASE_CONFIG: JSON.stringify(firebase) }, { VITE_API_URL: api }, { VITE_FIREBASE_CONFIG: '{', VITE_API_URL: api }, { VITE_FIREBASE_CONFIG: 'null', VITE_API_URL: api },
    { VITE_FIREBASE_CONFIG: JSON.stringify({ ...firebase, databaseURL: undefined }), VITE_API_URL: api }, { VITE_FIREBASE_CONFIG: JSON.stringify(firebase), VITE_API_URL: 'nada' }]) expect(readConfig(env)).toBeNull();
});
