// lib/api.ts

import axios from "axios";

const API_BASE_URL = import.meta.env.VITE_API_URL || "http://localhost:3001";

const api = axios.create({
  baseURL: API_BASE_URL,
  withCredentials: true,
  headers: {
    "Content-Type": "application/json",
  },
});

// ============================================
// REFRESH TOKEN
// ============================================

let isRefreshing = false;
let refreshSubscribers: Array<() => void> = [];

api.interceptors.response.use(
  (response) => response,

  async (error) => {
    const originalRequest = error.config;

    if (
      error.response?.status === 401 &&
      !originalRequest._retry &&
      !originalRequest.url?.includes("/auth/") &&
      !originalRequest.url?.includes("/api/chat")
    ) {
      if (isRefreshing) {
        return new Promise((resolve) => {
          refreshSubscribers.push(() => {
            resolve(api(originalRequest));
          });
        });
      }

      originalRequest._retry = true;
      isRefreshing = true;

      try {
        await api.post("/auth/refresh");

        isRefreshing = false;

        refreshSubscribers.forEach((callback) => callback());
        refreshSubscribers = [];

        return api(originalRequest);
      } catch (refreshError) {
        isRefreshing = false;
        refreshSubscribers = [];

        window.location.href = "/login";

        return Promise.reject(refreshError);
      }
    }

    return Promise.reject(error);
  },
);

// ============================================
// INTERFACES
// ============================================

export interface Client {
  id: number;
  nom: string;
  prenom?: string;
  email?: string;
  telephone?: string;
  adresse?: string;
  code_postal?: string;
  ville?: string;

  type: "particulier" | "entreprise";

  siret?: string;
  matricule_fiscal?: string;
  raison_sociale?: string;
  note?: string;

  date_creation: string;

  pays_id: number;

  adresse_legale?: string;
}

// ============================================
// TVA
// ============================================

export interface TauxTva {
  id: number;
  pays_id: number;
  taux: number;
  libelle: string;
  date_debut: string;
  date_fin?: string | null;
}

// ============================================
// PRODUIT / SERVICE
// ============================================

export interface Product {
  id: number;

  nom: string;

  description?: string;

  prix_unitaire_ht: number;

  unite: string;

  taux_tva_id: number;

  taux_tva?: TauxTva;

  type: "PRODUIT" | "SERVICE";

  actif: boolean;

  categorie_id?: number;
}

// ============================================
// FACTURE
// ============================================

export interface Invoice {
  id: number;

  numero: string;

  client_id: number;

  client?: Client;

  /**
   * Pays fiscal de l'entreprise.
   * Déterminé côté backend.
   */
  pays_id: number;

  statut:
    | "BROUILLON"
    | "ENVOYEE"
    | "PARTIELLEMENT_PAYEE"
    | "PAYEE"
    | "EN_RETARD"
    | "ANNULEE";

  date_emission: string;

  date_echeance: string;

  total_ht: number;

  total_tva: number;

  total_ttc: number;

  /**
   * Devise de l'entreprise.
   * Déterminée côté backend.
   */
  devise: string;

  mode_paiement?: "CB" | "CHEQUE" | "VIREMENT" | "ESPECES";

  est_acompte: boolean;

  facture_ligne?: InvoiceLine[];
}

// ============================================
// LIGNE FACTURE
// ============================================

export interface InvoiceLine {
  id: number;

  facture_id: number;

  produit_id?: number;

  description: string;

  quantite: number;

  prix_unitaire_ht: number;

  taux_tva: number;

  montant_ht: number;

  montant_tva: number;

  montant_ttc: number;

  type_ligne: "PRODUIT" | "SERVICE" | "REMISE";
}

// ============================================
// PAYLOADS FACTURE
// ============================================

export interface FactureLignePayload {
  /**
   * Ligne catalogue.
   */
  produit_id?: number;

  description?: string;

  quantite: number;

  /**
   * Utilisés uniquement pour une ligne REMISE.
   */
  prix_unitaire_ht?: number;

  taux_tva?: number;

  type_ligne?: "PRODUIT" | "SERVICE" | "REMISE";
}

export interface CreateFacturePayload {
  /**
   * Le client est envoyé.
   *
   * PAS de pays_id.
   * PAS de devise.
   *
   * Le backend détermine ces valeurs
   * depuis l'entreprise active.
   */
  client_id: number;

  date_echeance: string;

  mode_paiement?: "CB" | "CHEQUE" | "VIREMENT" | "ESPECES";

  lignes: FactureLignePayload[];
}

export type UpdateFacturePayload = Partial<CreateFacturePayload>;

// ============================================
// LIGNE DEVIS
// ============================================

export interface QuoteLine {
  id: number;

  devis_id: number;

  produit_id?: number;

  description: string;

  quantite: number;

  prix_unitaire_ht: number;

  taux_tva: number;

  montant_ht: number;

  montant_tva: number;

  montant_ttc: number;

  type_ligne: "PRODUIT" | "SERVICE" | "REMISE";
}

// ============================================
// DEVIS
// ============================================

export interface Quote {
  id: number;

  numero: string;

  client_id: number;

  client?: Client;

  statut: "BROUILLON" | "ENVOYE" | "ACCEPTE" | "REFUSE" | "EXPIRE" | "CONVERTI";

  date_creation: string;

  date_validite: string;

  pays_id: number;

  total_ht: number;

  total_tva: number;

  total_ttc: number;

  devise: string;

  devis_ligne?: QuoteLine[];
}

// ============================================
// PAYLOADS DEVIS
// ============================================

export interface DevisLignePayload {
  produit_id: number;
  description?: string;
  quantite: number;
}

export interface CreateDevisPayload {
  client_id: number;
  pays_id: number;
  date_validite: string;
  devise?: string;
  lignes: DevisLignePayload[];
}

export type UpdateDevisPayload = Partial<CreateDevisPayload>;

// ============================================
// PAYS
// ============================================

export interface Pays {
  id: number;

  nom: string;

  code_iso: string;

  devise: string;
}

// ============================================
// ENTREPRISE
// ============================================

export interface Entreprise {
  id: number;

  utilisateur_id: number;

  type_structure: string;

  nom_entreprise?: string;

  matricule_fiscal: string;

  siret?: string;

  adresse: string;

  code_postal?: string;

  ville: string;

  pays_id: number;

  representant_legal?: string;

  logo_url?: string;
}

// ============================================
// CATEGORIE
// ============================================

export interface Categorie {
  id: number;

  nom: string;

  description?: string;

  parent_id?: number | null;
}

// ============================================
// CLIENTS API
// ============================================

export const clientsApi = {
  getAll: async () => {
    const response = await api.get<Client[]>("/client");

    return response.data;
  },

  getById: async (id: number) => {
    const response = await api.get<Client>(`/client/${id}`);

    return response.data;
  },

  create: async (client: Omit<Client, "id" | "date_creation">) => {
    const response = await api.post<Client>("/client", client);

    return response.data;
  },

  update: async (id: number, client: Omit<Client, "id" | "date_creation">) => {
    const response = await api.put<Client>(`/client/${id}`, client);

    return response.data;
  },

  delete: async (id: number) => {
    await api.delete(`/client/${id}`);
  },
};

// ============================================
// PRODUCTS API
// ============================================

export const productsApi = {
  getAll: async () => {
    const response = await api.get<Product[]>("/produit-service");

    return response.data;
  },

  getById: async (id: number) => {
    const response = await api.get<Product>(`/produit-service/${id}`);

    return response.data;
  },

  create: async (product: Omit<Product, "id">) => {
    const response = await api.post<Product>("/produit-service", product);

    return response.data;
  },

  update: async (id: number, product: Omit<Product, "id">) => {
    const response = await api.put<Product>(`/produit-service/${id}`, product);

    return response.data;
  },

  delete: async (id: number) => {
    await api.delete(`/produit-service/${id}`);
  },
};

// ============================================
// INVOICES API
// ============================================

export const invoicesApi = {
  getAll: async () => {
    const response = await api.get<Invoice[]>("/factures");

    return response.data;
  },

  getById: async (id: number) => {
    const response = await api.get<Invoice>(`/factures/${id}`);

    return response.data;
  },

  create: async (invoice: CreateFacturePayload) => {
    const response = await api.post<Invoice>("/factures", invoice);

    return response.data;
  },

  update: async (id: number, invoice: UpdateFacturePayload) => {
    const response = await api.put<Invoice>(`/factures/${id}`, invoice);

    return response.data;
  },

  delete: async (id: number) => {
    await api.delete(`/factures/${id}`);
  },

  changeStatus: async (id: number, statut: Invoice["statut"]) => {
    const response = await api.patch<Invoice>(`/factures/${id}/statut`, {
      statut,
    });

    return response.data;
  },

  downloadPdf: async (id: number) => {
    const response = await api.get<Blob>(`/factures/${id}/pdf`, {
      responseType: "blob",
    });

    return response.data;
  },
};

// ============================================
// QUOTES API
// ============================================

export const quotesApi = {
  getAll: async () => {
    const response = await api.get<Quote[]>("/devis");

    return response.data;
  },

  getById: async (id: number) => {
    const response = await api.get<Quote>(`/devis/${id}`);

    return response.data;
  },

  create: async (quote: CreateDevisPayload) => {
    const response = await api.post<Quote>("/devis", quote);

    return response.data;
  },

  update: async (id: number, quote: UpdateDevisPayload) => {
    const response = await api.put<Quote>(`/devis/${id}`, quote);

    return response.data;
  },

  delete: async (id: number) => {
    await api.delete(`/devis/${id}`);
  },

  changeStatus: async (id: number, statut: Quote["statut"]) => {
    const response = await api.patch<Quote>(`/devis/${id}/statut`, {
      statut,
    });

    return response.data;
  },

  downloadPdf: async (id: number) => {
    const response = await api.get<Blob>(`/devis/${id}/pdf`, {
      responseType: "blob",
    });

    return response.data;
  },

  convertToInvoice: async (devisId: number, delaiPaiementJours?: number) => {
    const response = await api.post<Invoice>(
      `/factures/depuis-devis/${devisId}`,
      {
        delai_paiement_jours: delaiPaiementJours,
      },
    );

    return response.data;
  },
};

// ============================================
// CHAT API
// ============================================

export const chatApi = {
  sendMessage: async (message: string) => {
    const response = await api.post<{
      response: string;
    }>("/api/chat", {
      message,
    });

    return response.data;
  },
};

// ============================================
// DASHBOARD API
// ============================================

export interface DashboardStats {
  // KPI principaux
  revenue: number;
  collected: number;
  outstanding: number;
  overdueAmount: number;

  // Volumes
  totalInvoices: number;
  unpaidInvoices: number;
  overdueInvoices: number;
  activeClients: number;

  // Performance
  paymentRate: number;

  // Évolution
  revenueChange: number;
  invoiceChange: number;
  clientChange: number;
}

export interface RevenueEvolution {
  period: string;
  revenue: number;
  invoices: number;
}

export interface InvoiceStatusDistribution {
  statut:
    | "BROUILLON"
    | "ENVOYEE"
    | "PARTIELLEMENT_PAYEE"
    | "PAYEE"
    | "EN_RETARD"
    | "ANNULEE";

  count: number;
}

export interface DashboardTopClient {
  nom: string;
  montant: number;
  nombre_factures: number;
  montant_impaye: number;
}

export interface DashboardRecentInvoice {
  numero: string;
  client: string;
  montant: number;
  statut:
    | "BROUILLON"
    | "ENVOYEE"
    | "PARTIELLEMENT_PAYEE"
    | "PAYEE"
    | "EN_RETARD"
    | "ANNULEE";
  date_emission: string;
}

export interface DashboardOverdueInvoice {
  numero: string;
  client: string;
  montant: number;
  date_echeance: string;
  jours_retard: number;
}

export const dashboardApi = {
  // --------------------------------------------
  // KPI PRINCIPAUX
  // GET /dashboard/stats
  // --------------------------------------------

  getStats: async (): Promise<DashboardStats> => {
    const response = await api.get<DashboardStats>("/dashboard/stats");

    return response.data;
  },

  // --------------------------------------------
  // EVOLUTION DU CA
  // GET /dashboard/revenue-evolution
  // --------------------------------------------

  getRevenueEvolution: async (): Promise<RevenueEvolution[]> => {
    const response = await api.get<RevenueEvolution[]>(
      "/dashboard/revenue-evolution",
    );

    return response.data;
  },

  // --------------------------------------------
  // REPARTITION DES FACTURES
  // GET /dashboard/invoice-status
  // --------------------------------------------

  getInvoiceStatus: async (): Promise<InvoiceStatusDistribution[]> => {
    const response = await api.get<InvoiceStatusDistribution[]>(
      "/dashboard/invoice-status",
    );

    return response.data;
  },

  // --------------------------------------------
  // TOP CLIENTS
  // GET /dashboard/top-clients
  // --------------------------------------------

  getTopClients: async (): Promise<DashboardTopClient[]> => {
    const response = await api.get<DashboardTopClient[]>(
      "/dashboard/top-clients",
    );

    return response.data;
  },

  // --------------------------------------------
  // FACTURES RECENTES
  // GET /dashboard/recent-invoices
  // --------------------------------------------

  getRecentInvoices: async (): Promise<DashboardRecentInvoice[]> => {
    const response = await api.get<DashboardRecentInvoice[]>(
      "/dashboard/recent-invoices",
    );

    return response.data;
  },

  // --------------------------------------------
  // FACTURES EN RETARD
  // GET /dashboard/overdue-invoices
  // --------------------------------------------

  getOverdueInvoices: async (): Promise<DashboardOverdueInvoice[]> => {
    const response = await api.get<DashboardOverdueInvoice[]>(
      "/dashboard/overdue-invoices",
    );

    return response.data;
  },
};

// ============================================
// VAT RULES API
// ============================================

export const vatApi = {
  getCountryRules: async (country: string) => {
    const response = await api.get(`/regles-pays/${country}`);

    return response.data;
  },
};

// ============================================
// PAYS API
// ============================================

export const paysApi = {
  getAll: async () => {
    const response = await api.get<Pays[]>("/pays");

    return response.data;
  },

  getById: async (id: number) => {
    const response = await api.get<Pays>(`/pays/${id}`);

    return response.data;
  },
};

// ============================================
// ENTREPRISE API
// ============================================

export const entreprisesApi = {
  create: async (data: {
    type_structure: string;
    nom_entreprise?: string;
    matricule_fiscal: string;
    siret?: string;
    adresse: string;
    code_postal?: string;
    ville: string;
    pays_id: number;
    representant_legal?: string;
    logo_url?: string;
  }) => {
    const response = await api.post("/entreprises", data);

    return response.data;
  },

  getMesEntreprises: async () => {
    const response = await api.get("/entreprises/mes-entreprises");

    return response.data;
  },

  getById: async (id: number) => {
    const response = await api.get(`/entreprises/${id}`);

    return response.data;
  },

  update: async (
    id: number,
    data: {
      type_structure?: string;
      nom_entreprise?: string;
      matricule_fiscal?: string;
      siret?: string;
      adresse?: string;
      code_postal?: string;
      ville?: string;
      pays_id?: number;
      representant_legal?: string;
      logo_url?: string;
    },
  ) => {
    const response = await api.put(`/entreprises/${id}`, data);

    return response.data;
  },
};

// ============================================
// CATEGORIES API
// ============================================

export const categoriesApi = {
  getAll: async () => {
    const response = await api.get<Categorie[]>("/categories");

    return response.data;
  },

  getRoot: async () => {
    const response = await api.get<Categorie[]>("/categories/root");

    return response.data;
  },

  getChildren: async (id: number) => {
    const response = await api.get<Categorie[]>(`/categories/${id}/children`);

    return response.data;
  },

  getById: async (id: number) => {
    const response = await api.get<Categorie>(`/categories/${id}`);

    return response.data;
  },

  create: async (data: {
    nom: string;
    description?: string;
    parent_id?: number;
  }) => {
    const response = await api.post<Categorie>("/categories", data);

    return response.data;
  },

  update: async (
    id: number,
    data: {
      nom?: string;
      description?: string;
      parent_id?: number;
    },
  ) => {
    const response = await api.put<Categorie>(`/categories/${id}`, data);

    return response.data;
  },

  delete: async (id: number) => {
    await api.delete(`/categories/${id}`);
  },
};

// ============================================
// TAUX TVA API
// ============================================

export const tauxTvaApi = {
  getAll: async () => {
    const response = await api.get<TauxTva[]>("/taux-tva");

    return response.data;
  },

  getByPays: async (paysId: number) => {
    const response = await api.get<TauxTva[]>(`/taux-tva/pays/${paysId}`);

    return response.data;
  },

  getByEntreprise: async () => {
    const response = await api.get<TauxTva[]>("/taux-tva/entreprise");

    return response.data;
  },

  getById: async (id: number) => {
    const response = await api.get<TauxTva>(`/taux-tva/${id}`);

    return response.data;
  },

  getDefaultByPays: async (paysId: number) => {
    const response = await api.get<TauxTva>(`/taux-tva/pays/${paysId}/default`);

    return response.data;
  },
};

// ============================================
// AUTH API
// ============================================

export const authApi = {
  register: async (data: {
    email: string;
    password: string;
    prenom?: string;
    nom?: string;
    telephone?: string;
  }) => {
    const response = await api.post("/auth/register", data);

    return response.data;
  },

  login: async (email: string, password: string) => {
    const response = await api.post("/auth/login", {
      email,
      password,
    });

    return response.data;
  },

  selectEnterprise: async (entrepriseId: number) => {
    const response = await api.post("/auth/choisir-entreprise", {
      entreprise_id: entrepriseId,
    });

    return response.data;
  },

  logout: async () => {
    const response = await api.post("/auth/logout");

    return response.data;
  },

  refresh: async () => {
    const response = await api.post("/auth/refresh");

    return response.data;
  },

  me: async () => {
    const response = await api.get("/auth/me");

    return response.data;
  },

  // ✅ MODIFICATION : URL changée vers /utilisateurs/profile
  updateProfile: async (data: {
    prenom?: string;
    nom?: string;
    telephone?: string;
  }) => {
    const response = await api.put("/utilisateurs/profile", data);

    return response.data;
  },
};

export default api;
