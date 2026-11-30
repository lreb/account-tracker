/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/client" />

declare const __APP_VERSION__: string

interface ImportMetaEnv {
  /** PostHog project API key. When absent, no analytics are collected or sent. */
  readonly VITE_POSTHOG_KEY?: string
  /** PostHog ingestion host. Required whenever a PostHog project key is configured. */
  readonly VITE_POSTHOG_HOST?: string
}
