const targets = [
  process.env.CARGORUN_API_HEALTH_URL ?? "http://localhost:4100/health",
  process.env.CARGORUN_WEB_HEALTH_URL ?? "http://localhost:4200/health",
  process.env.CARGORUN_MOBILE_HEALTH_URL ?? "http://localhost:4300/health"
];

for (const target of targets) {
  const response = await fetch(target);
  if (!response.ok) {
    throw new Error(`${target} returned ${response.status}`);
  }
  console.log(`${target} ok`);
}
