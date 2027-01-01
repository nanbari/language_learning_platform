import { describe, it, expect } from "vitest";
import { accountStatus } from "@/lib/accountStatus";

describe("état du compte d'un élève", () => {
  it("lien jamais ouvert : pas encore de mot de passe", () => {
    expect(accountStatus({ email_confirmed_at: null, last_sign_in_at: null })).toEqual({ state: "waiting" });
  });

  it("mot de passe choisi : l'ouverture du lien juste avant ne compte pas comme une connexion", () => {
    expect(accountStatus({
      email_confirmed_at: "2027-01-02T10:00:00Z",
      last_sign_in_at: "2027-01-02T10:00:30Z",
      app_metadata: { password_set_at: "2027-01-02T10:01:00Z" },
    })).toEqual({ state: "password", since: "2027-01-02T10:01:00Z" });
  });

  it("connexion après le choix du mot de passe : date de la dernière connexion", () => {
    expect(accountStatus({
      email_confirmed_at: "2027-01-02T10:00:00Z",
      last_sign_in_at: "2027-01-05T17:00:00Z",
      app_metadata: { password_set_at: "2027-01-02T10:01:00Z" },
    })).toEqual({ state: "active", lastLogin: "2027-01-05T17:00:00Z" });
  });

  it("compte activé avant ce suivi : la confirmation de l'adresse tient lieu de date", () => {
    expect(accountStatus({ email_confirmed_at: "2026-12-01T10:00:00Z", last_sign_in_at: "2026-12-03T09:00:00Z" })).toEqual({ state: "active", lastLogin: "2026-12-03T09:00:00Z" });
    expect(accountStatus({ email_confirmed_at: "2026-12-01T10:00:00Z", last_sign_in_at: "2026-12-01T10:00:05Z" })).toEqual({ state: "password", since: "2026-12-01T10:00:00Z" });
  });
});
