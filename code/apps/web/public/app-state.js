export function createEmptyStartState() {
  return {
    workspace: {
      id: "",
      organizationId: "",
      planCode: "standard",
      trialStartedAt: "",
      trialEndsAt: "",
      status: "active",
      limits: {
        orders: Number.MAX_SAFE_INTEGER,
        vehicles: Number.MAX_SAFE_INTEGER,
        documents: Number.MAX_SAFE_INTEGER,
        savedAddresses: Number.MAX_SAFE_INTEGER,
        integrationsEnabled: true,
        advancedPlanningEnabled: true
      },
      usage: {
        orders: 0,
        vehicles: 0,
        documents: 0,
        savedAddresses: 0
      },
      completedSteps: {
        onboarded: false,
        quickSetup: false,
        firstOrder: false,
        firstDocument: false
      },
      createdAt: "",
      updatedAt: ""
    },
    addresses: [],
    finance: {
      workspace: null,
      totals: {
        orders: 0,
        priceAmount: 0,
        invoicesAmount: 0,
        paidAmount: 0,
        receivableAmount: 0,
        marginAmount: 0,
        currency: "RUB"
      },
      rows: []
    },
    returnLoads: []
  };
}

export function normalizeStartState(value) {
  const empty = createEmptyStartState();
  return {
    workspace: {
      ...empty.workspace,
      ...(value?.workspace || {}),
      limits: {
        ...empty.workspace.limits,
        ...(value?.workspace?.limits || {})
      },
      usage: {
        ...empty.workspace.usage,
        ...(value?.workspace?.usage || {})
      },
      completedSteps: {
        ...empty.workspace.completedSteps,
        ...(value?.workspace?.completedSteps || {})
      }
    },
    addresses: value?.addresses || [],
    finance: {
      ...empty.finance,
      ...(value?.finance || {}),
      totals: {
        ...empty.finance.totals,
        ...(value?.finance?.totals || {})
      },
      rows: value?.finance?.rows || []
    },
    returnLoads: value?.returnLoads || []
  };
}

export function createEmptyIntegrationsState() {
  return {
    systems: [],
    tasks: [],
    logs: [],
    mappings: [],
    deliveryProviders: [],
    deliveryAttempts: [],
    deadLetters: [],
    operatorFeed: [],
    alerts: [],
    monitoring: {
      totals: {
        activeSystems: 0,
        queuedTasks: 0,
        failedTasks: 0,
        openDeadLetters: 0,
        activeDeliveryProviders: 0,
        failingDeliveryProviders: 0,
        alerts: 0
      },
      alerts: [],
      latest: []
    }
  };
}

export function createEmptyCommercialOfficeState() {
  return {
    metrics: {
      cards: 0,
      activeClients: 0,
      carriers: 0,
      openRequests: 0,
      convertedRequests: 0,
      openClaims: 0,
      problemTrips: 0,
      marginAmount: 0,
      marginPercent: 0
    },
    cards: [],
    requests: [],
    interactions: [],
    claims: [],
    problemTrips: [],
    reports: {
      byClient: emptyCommercialReport("client"),
      byDirection: emptyCommercialReport("direction"),
      byCarrier: emptyCommercialReport("carrier"),
      byManager: emptyCommercialReport("manager"),
      byMargin: emptyCommercialReport("margin")
    }
  };
}

export function normalizeCommercialOfficeState(value) {
  const empty = createEmptyCommercialOfficeState();
  return {
    ...empty,
    ...(value || {}),
    metrics: {
      ...empty.metrics,
      ...(value?.metrics || {})
    },
    cards: value?.cards || [],
    requests: value?.requests || [],
    interactions: value?.interactions || [],
    claims: value?.claims || [],
    problemTrips: value?.problemTrips || [],
    reports: {
      ...empty.reports,
      ...(value?.reports || {})
    }
  };
}

function emptyCommercialReport(groupBy) {
  return {
    type: "commercial",
    groupBy,
    generatedAt: "",
    rows: [],
    totals: {
      requestsCount: 0,
      convertedCount: 0,
      ordersCount: 0,
      revenueAmount: 0,
      expectedCostAmount: 0,
      marginAmount: 0,
      marginPercent: 0,
      openClaims: 0
    }
  };
}

export function createEmptySupportState() {
  return {
    summary: {
      openAlerts: 0,
      recentAuditEntries: 0,
      recentRequestLogs: 0,
      activeSessions: 0,
      pendingPasswordResets: 0,
      failedIntegrations: 0
    },
    audit: {
      query: {
        action: "",
        entityType: "",
        entityId: "",
        actorUserId: "",
        limit: 20
      },
      total: 0,
      availableActions: [],
      availableEntityTypes: [],
      availableActors: [],
      data: []
    },
    backups: [],
    security: {
      sessions: {
        total: 0,
        active: 0,
        revoked: 0,
        expired: 0,
        byClientType: {}
      },
      passwordResets: {
        pending: 0,
        consumed: 0,
        expired: 0,
        cancelled: 0
      },
      rateLimits: {
        hits: 0,
        byScope: {}
      },
      recentEvents: [],
      impersonationPolicy: {
        mode: "disabled",
        requiresReason: true,
        note: "Вход от имени пользователя отключен."
      }
    },
    integrations: {
      monitoring: createEmptyIntegrationsState().monitoring,
      failedTasks: [],
      failedLogs: [],
      openDeadLetters: [],
      failingProviders: []
    },
    requestLogs: [],
    alerts: []
  };
}

export function normalizeSupportState(value) {
  const empty = createEmptySupportState();
  const emptyMonitoring = createEmptyIntegrationsState().monitoring;
  return {
    ...empty,
    ...(value || {}),
    summary: {
      ...empty.summary,
      ...(value?.summary || {})
    },
    audit: {
      ...empty.audit,
      ...(value?.audit || {}),
      query: {
        ...empty.audit.query,
        ...(value?.audit?.query || {})
      }
    },
    security: {
      ...empty.security,
      ...(value?.security || {}),
      sessions: {
        ...empty.security.sessions,
        ...(value?.security?.sessions || {}),
        byClientType: value?.security?.sessions?.byClientType || {}
      },
      passwordResets: {
        ...empty.security.passwordResets,
        ...(value?.security?.passwordResets || {})
      },
      rateLimits: {
        ...empty.security.rateLimits,
        ...(value?.security?.rateLimits || {}),
        byScope: value?.security?.rateLimits?.byScope || {}
      },
      impersonationPolicy: {
        ...empty.security.impersonationPolicy,
        ...(value?.security?.impersonationPolicy || {})
      }
    },
    integrations: {
      ...empty.integrations,
      ...(value?.integrations || {}),
      monitoring: {
        ...emptyMonitoring,
        ...(value?.integrations?.monitoring || {}),
        totals: {
          ...emptyMonitoring.totals,
          ...(value?.integrations?.monitoring?.totals || {})
        }
      }
    }
  };
}

export function createEmptyAdminPlatformState() {
  return {
    modules: [],
    fieldSchemas: [],
    serviceUsers: [],
    billingAccount: null,
    billingDocuments: [],
    billingPayments: [],
    billingWriteOffs: [],
    billingSummary: {
      outstandingAmount: 0,
      paidAmount: 0,
      writtenOffAmount: 0
    },
    moduleCatalog: [],
    fieldCatalog: {
      order: [],
      cargo: [],
      order_point: [],
      bid: []
    },
    catalog: {
      routeTemplates: [],
      documentTemplates: [],
      integrationSystems: [],
      classifications: []
    },
    issuedCredentials: null
  };
}

export function createEmptyFmsState() {
  return {
    generatedAt: "",
    summary: {
      blockedVehicles: 0,
      activeServiceWorks: 0,
      openDriverRequests: 0,
      releaseBlocked: 0
    },
    readiness: [],
    maintenancePlans: [],
    serviceWindows: [],
    shiftHandovers: [],
    driverRequests: [],
    serviceWorks: [],
    inspectionRecords: [],
    resourceDocuments: [],
    readinessEvidence: [],
    servicePointEvents: [],
    releaseReadiness: []
  };
}

export function normalizeFmsState(payload) {
  const empty = createEmptyFmsState();
  const source = payload && typeof payload === "object" ? payload : {};
  return {
    ...empty,
    generatedAt: source.generatedAt || "",
    summary: source.summary ?? empty.summary,
    readiness: Array.isArray(source.readiness) ? source.readiness : [],
    maintenancePlans: Array.isArray(source.maintenancePlans) ? source.maintenancePlans : [],
    serviceWindows: Array.isArray(source.serviceWindows) ? source.serviceWindows : [],
    shiftHandovers: Array.isArray(source.shiftHandovers) ? source.shiftHandovers : [],
    driverRequests: Array.isArray(source.driverRequests) ? source.driverRequests : [],
    serviceWorks: Array.isArray(source.serviceWorks) ? source.serviceWorks : [],
    inspectionRecords: Array.isArray(source.inspectionRecords) ? source.inspectionRecords : [],
    resourceDocuments: Array.isArray(source.resourceDocuments) ? source.resourceDocuments : [],
    readinessEvidence: Array.isArray(source.readinessEvidence) ? source.readinessEvidence : [],
    servicePointEvents: Array.isArray(source.servicePointEvents) ? source.servicePointEvents : [],
    releaseReadiness: Array.isArray(source.releaseReadiness) ? source.releaseReadiness : []
  };
}

export function normalizeAdminPlatformState(payload, { previousIssuedCredentials = null } = {}) {
  const empty = createEmptyAdminPlatformState();
  const source = payload && typeof payload === "object" ? payload : {};
  return {
    ...empty,
    modules: Array.isArray(source.modules) ? source.modules : [],
    fieldSchemas: Array.isArray(source.fieldSchemas) ? source.fieldSchemas : [],
    serviceUsers: Array.isArray(source.serviceUsers) ? source.serviceUsers : [],
    billingAccount: source.billingAccount ?? null,
    billingDocuments: Array.isArray(source.billingDocuments) ? source.billingDocuments : [],
    billingPayments: Array.isArray(source.billingPayments) ? source.billingPayments : [],
    billingWriteOffs: Array.isArray(source.billingWriteOffs) ? source.billingWriteOffs : [],
    billingSummary: source.billingSummary ?? empty.billingSummary,
    moduleCatalog: Array.isArray(source.moduleCatalog) ? source.moduleCatalog : [],
    fieldCatalog: {
      ...empty.fieldCatalog,
      ...(source.fieldCatalog ?? {})
    },
    catalog: {
      routeTemplates: Array.isArray(source.catalog?.routeTemplates) ? source.catalog.routeTemplates : [],
      documentTemplates: Array.isArray(source.catalog?.documentTemplates) ? source.catalog.documentTemplates : [],
      integrationSystems: Array.isArray(source.catalog?.integrationSystems) ? source.catalog.integrationSystems : [],
      classifications: Array.isArray(source.catalog?.classifications) ? source.catalog.classifications : []
    },
    issuedCredentials: previousIssuedCredentials
  };
}

export function createEmptyOrderWorkspace() {
  return {
    detail: null,
    routes: [],
    geofences: [],
    executionSummary: null,
    executionEvents: [],
    etaHistory: [],
    incidents: [],
    documents: [],
    files: [],
    originals: [],
    etrns: [],
    etrnTitles: [],
    etrnEvents: [],
    etrnSends: [],
    edoSends: [],
    edoHistory: [],
    finance: null,
    track: [],
    providerConnections: [],
    diagnostics: [],
    vehicleStatus: null
  };
}

export function createEmptyLoadsState() {
  return {
    orders: [],
    partners: [],
    offers: [],
    watched: [],
    detail: null
  };
}
