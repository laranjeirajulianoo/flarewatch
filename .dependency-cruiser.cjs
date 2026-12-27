/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    {
      name: "no-circular",
      severity: "error",
      comment: "Circular dependencies break Clean Architecture and cause subtle runtime bugs.",
      from: {},
      to: { circular: true },
    },
    {
      name: "no-orphans",
      severity: "error",
      comment: "Every source module must be reachable from an entrypoint.",
      from: {
        orphan: true,
        pathNot: [
          "^src/index\\.ts$",
          "^src/server-node\\.ts$",
          "^src/node-compat\\.d\\.ts$",
          "^src/generated-themes\\.ts$",
        ],
      },
      to: {},
    },
    {
      name: "ui-isolation",
      severity: "error",
      comment: "UI templates must stay pure and never import routes, adapters, checker, or runtime servers.",
      from: { path: "^src/ui/" },
      to: { path: "^src/(routes|adapters|middleware|checker|alerts|alert-queue|server-node)" },
    },
    {
      name: "routes-portable",
      severity: "error",
      comment: "Route handlers must stay runtime-agnostic (never import Node adapters or server-node).",
      from: { path: "^src/routes/" },
      to: { path: "^src/(adapters|server-node)" },
    },
    {
      name: "core-no-upper-layers",
      severity: "error",
      comment: "Core domain modules must not depend on HTTP routes, UI, middleware, or runtime adapters.",
      from: {
        path: "^src/(checker|metrics|alerts|alert-queue|importers|version|security|crypto|session|login-limit|cf-access|theme|cache|types)\\.ts$",
      },
      to: { path: "^src/(routes|ui|middleware|adapters|server-node|index)" },
    },
    {
      name: "domain-pure",
      severity: "error",
      comment: "src/domain/ must remain pure (no application, infrastructure, interfaces, routes, UI, middleware, or runtime adapters).",
      from: { path: "^src/domain/" },
      to: { path: "^src/(application|infrastructure|interfaces|routes|ui|middleware|adapters|server-node|index)" },
    },
    {
      name: "application-isolated",
      severity: "error",
      comment: "src/application/ use cases must not depend on HTTP/UI interfaces or concrete runtime adapters.",
      from: { path: "^src/application/" },
      to: { path: "^src/(interfaces|routes|ui|adapters|server-node|index)" },
    },
    {
      name: "infrastructure-no-interfaces",
      severity: "error",
      comment: "src/infrastructure/ adapters/repositories must never depend on HTTP routes, UI, or app entrypoint.",
      from: { path: "^src/infrastructure/" },
      to: { path: "^src/(interfaces|routes|ui|index)" },
    },
    {
      name: "interfaces-no-runtime-adapters",
      severity: "error",
      comment: "src/interfaces/ must stay runtime-agnostic and never import Node adapters or server-node.",
      from: { path: "^src/interfaces/" },
      to: { path: "^src/(adapters|server-node)" },
    },
  ],
  options: {
    tsPreCompilationDeps: true,
    tsConfig: { fileName: "tsconfig.json" },
    doNotFollow: { path: "node_modules" },
    enhancedResolveOptions: {
      exportsFields: ["exports"],
      conditionNames: ["import", "require", "node", "default"],
    },
  },
};
