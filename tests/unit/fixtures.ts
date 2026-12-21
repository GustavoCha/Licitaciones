import { readFileSync } from "node:fs";
import path from "node:path";

const FIXTURES = path.join(process.cwd(), "tests", "fixtures", "chilecompra");

export function fixtureText(name: string): string {
  return readFileSync(path.join(FIXTURES, name), "utf8");
}

export function fixtureDetail(name: string): unknown {
  const body = JSON.parse(fixtureText(name)) as { Listado: unknown[] };
  return body.Listado[0];
}
