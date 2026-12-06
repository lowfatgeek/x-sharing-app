/// <reference types="astro/client" />

declare namespace App {
  interface Locals {
    isAdmin: boolean;
    visitorId: string;
    unlockSubmittedUrl?: string;
  }

  interface SessionData {
    admin?: {
      token: string;
    };
    adminFlash?: {
      type: 'error' | 'success';
      message: string;
      fieldErrors?: Record<string, string[]>;
      values?: Record<string, unknown>;
    };
  }
}
