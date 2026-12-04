/**
 * Application environment configuration for the web frontend.
 */
export const SAME_ORIGIN_API = process.env.NEXT_PUBLIC_SAME_ORIGIN_API === "1";

export const API_BASE_URL = SAME_ORIGIN_API ? "" : (
  process.env.NEXT_PUBLIC_API_URL ||
  (typeof window !== 'undefined'
    ? `${window.location.protocol}//${window.location.hostname}:8000`
    : 'http://localhost:8000'));

export const APP_CONFIG = {
  title: 'SABTRACK 3.0',
  officialTitle:
    'SABTRACK: A Digital Governance Platform for Garbage Collection Scheduling, Community Violation Reporting, and Gamified Waste Management Engagement in Barangay Sabang',
  community: 'Barangay Sabang, Lipa City, Batangas',
  version: '3.0.0-dev',
};
