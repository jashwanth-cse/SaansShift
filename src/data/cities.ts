import type { CityId, CityMeta } from "@/domain/types";

/** Server-allowlisted Indian cities and CAMS forecast coordinates. */
export const CITIES: Record<CityId, CityMeta> = {
  delhi: {
    id: "delhi",
    label: "Delhi",
    region: "NCR (City Center)",
    latitude: 28.6139,
    longitude: 77.209,
  },
  noida: {
    id: "noida",
    label: "Noida",
    region: "NCR (Sector 18)",
    latitude: 28.5355,
    longitude: 77.391,
  },
  gurugram: {
    id: "gurugram",
    label: "Gurugram",
    region: "NCR (City Center)",
    latitude: 28.4595,
    longitude: 77.0266,
  },
  lucknow: {
    id: "lucknow",
    label: "Lucknow",
    region: "Uttar Pradesh",
    latitude: 26.8467,
    longitude: 80.9462,
  },
  chennai: {
    id: "chennai",
    label: "Chennai",
    region: "Tamil Nadu",
    latitude: 13.0827,
    longitude: 80.2707,
  },
};

/** Ordered list of supported cities for UI selectors. */
export const CITY_LIST: CityMeta[] = Object.values(CITIES);

/** Type guard verifying that a query parameter matches an allowlisted city ID. */
export function isAllowlistedCity(value: string): value is CityId {
  return Object.prototype.hasOwnProperty.call(CITIES, value);
}
