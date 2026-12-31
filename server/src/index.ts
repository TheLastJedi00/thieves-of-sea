import { createApp } from './app';
import { servicesFrom } from './services';

/** Na Vercel, o que se exporta; aqui, um servidor em `localhost:3000`. */
const app = createApp(servicesFrom(process.env));
export default app;

if (!process.env.VERCEL) {
  const port = Number(process.env.PORT ?? 3000);
  app.listen(port, () => console.log(`API em http://localhost:${port}`));
}
