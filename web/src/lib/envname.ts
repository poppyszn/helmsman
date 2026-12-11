/** The full name of an environment for people to read. The id (dev, prod) stays in URLs, the catalog and typed confirmations. */
const NAMES: Record<string, string> = {
  dev: "Develop",
  develop: "Develop",
  development: "Development",
  stage: "Staging",
  staging: "Staging",
  prod: "Production",
  production: "Production",
};

export function envLabel(env: string): string {
  return NAMES[env.toLowerCase()] ?? env.charAt(0).toUpperCase() + env.slice(1);
}
