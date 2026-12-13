ALTER TABLE "AuthProvider"
RENAME COLUMN "provierId" TO "providerId";

ALTER INDEX "AuthProvider_provider_provierId_key"
RENAME TO "AuthProvider_provider_providerId_key";
