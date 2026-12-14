import { defineConfig } from "cf/config";

export default defineConfig({
  worker: {
    name: "pulodogato-erp",
    compatibilityDate: "2026-12-14",
    assets: {
      notFoundHandling: "single-page-application",
    },
    observability: {
      enabled: true,
      traces: {
        enabled: true,
      },
    },
  },
});
