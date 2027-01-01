import { LocalCargoDesk } from '../cargo/desk';
import { rest } from '../items/galley';
import type { LocalServer } from '../net/local-transport';
import { Aboard, type AboardPort } from './aboard';
import { SoloBench } from './solo-bench';
import { SoloDamage } from './solo-damage';
import type { Vessel } from './vessel';

/** O dano e a carga de quem está sozinho no navio `own`: só neste cliente. Baixa-se depois de o navio aparecer. */
export function aloneOn(port: AboardPort, server: LocalServer, own: Vessel): { readonly aboard: Aboard; readonly bench: SoloBench; readonly wounds: SoloDamage } {
  const bench = new SoloBench(server);
  const wounds = new SoloDamage(own, (slot) => port.fleet.at(slot), (t) => {
    const { gear: { stove }, flood } = own;
    if (stove.meat) bench.tend(rest(stove, t, flood?.fireOutAt));
  });
  const aboard = new Aboard(port, wounds, new LocalCargoDesk(() => port.now()), { wounds, bench, rig: (controls) => bench.rig(controls) });
  return { aboard, bench, wounds };
}
