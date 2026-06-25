import posthogJs from "posthog-js";

if (!import.meta.env.DEV && import.meta.env.VITE_POSTHOG_KEY) {
  posthogJs.init(import.meta.env.VITE_POSTHOG_KEY as string, {
    api_host: "https://us.i.posthog.com",
    person_profiles: "identified_only",
    capture_pageview: true,
    capture_pageleave: true,
    autocapture: true,
  });
}

export const posthog = posthogJs;
