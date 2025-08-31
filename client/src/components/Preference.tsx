import React, { useEffect, useRef, useState, useCallback } from "react";
import Navigation from "./Navigation";
import "../styles/preferenceView.css";
import * as turf from "@turf/turf";
import Papa from "papaparse";
import proj4 from "proj4";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { GeoJsonObject } from 'geojson';
import { getUserFavorites, toggleFavorite as toggleFavoriteService } from '../services/favoritesService';

// Define SVY21 and WGS84 projections
proj4.defs(
  "SVY21",
  "+proj=tmerc +lat_0=1.366666666666667 +lon_0=103.8333333333333 +k=1 +x_0=28001.642 +y_0=38744.572 +ellps=WGS84 +units=m +no_defs"
);
proj4.defs("WGS84", "+proj=longlat +ellps=WGS84 +datum=WGS84 +no_defs");

declare global {
  interface Window {
    showBlockDetail?: (blockNumber: string) => void;
    toggleFavoriteFromMap?: (blockNumber: string) => void;
  }
}

// Interfaces
interface ApiData {
  type?: string;
  features?: Array<{
    type?: string;
    geometry: { type?: string; coordinates: number[][][] };
    properties: Record<string, any>;
  }>;
}

interface ResaleDataItem {
  month: string;
  town: string;
  flat_type: string;
  block: string;
  street_name: string;
  storey_range: string;
  floor_area_sqm: number;
  flat_model: string;
  lease_commence_date: string;
  remaining_lease: string;
  resale_price: number;
}

interface Point {
  lat: number;
  lng: number;
  name?: string;
  address?: string;
}

interface FetchResult<T> {
  data: T;
  success: boolean;
  error?: string;
}

type Preferences = {
  mrt_stations: number;
  hawker_centres: number;
  schools: number;
  clinics: number;
  selectedTowns: string[];
};

type FactorsData = {
  mrt_stations: Point[];
  hawker_centres: Point[];
  schools: Point[];
  clinics: Point[];
};

type DataStatus = {
  [key: string]: { status: "loading" | "success" | "error"; count: number; error?: string };
};

// Utility Functions
const formatDate = (dateString: string): string => {
  try {
    if (/^\d{4}-\d{2}$/.test(dateString)) {
      const [year, month] = dateString.split("-");
      const date = new Date(parseInt(year), parseInt(month) - 1, 1);
      return new Intl.DateTimeFormat("en-US", { year: "numeric", month: "long" }).format(date);
    }
    return dateString;
  } catch (error) {
    console.error("Error formatting date:", error);
    return dateString;
  }
};

const calculateDistance = (coord1: [number, number], coord2: [number, number]): number => {
  const toRadian = (degree: number) => degree * Math.PI / 180;
  const R = 6371; // Earth's radius in km
  const lat1 = toRadian(coord1[0]);
  const lon1 = toRadian(coord1[1]);
  const lat2 = toRadian(coord2[0]);
  const lon2 = toRadian(coord2[1]);
  const dLat = lat2 - lat1;
  const dLon = lon2 - lon1; // Fixed: properly define dLon as the difference of longitudes
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
};

const getPolygonCentroid = (points: number[][]): [number, number] => {
  if (!points || points.length === 0) return [0, 0];
  let area = 0;
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < points.length; i++) {
    const j = (i + 1) % points.length;
    const p1 = points[i];
    const p2 = points[j];
    const f = p1[1] * p2[0] - p1[0] * p2[1];
    area += f;
    cx += (p1[1] + p2[1]) * f;
    cy += (p1[0] + p2[0]) * f;
  }
  area *= 0.5;
  if (Math.abs(area) < 0.00001) {
    let sumLat = 0,
      sumLng = 0;
    points.forEach((p) => {
      sumLat += p[1];
      sumLng += p[0];
    });
    return [sumLat / points.length, sumLng / points.length];
  }
  area *= 6.0;
  cx /= area;
  cy /= area;
  return [cx, cy];
};

const getBlockCentroid = (feature: any): [number, number] => {
  if (!feature || !feature.geometry || !feature.geometry.coordinates) return [0, 0];
  try {
    if (feature.geometry.type === "MultiPolygon") {
      if (Array.isArray(feature.geometry.coordinates[0][0])) {
        return getPolygonCentroid(feature.geometry.coordinates[0][0]);
      }
    } else if (feature.geometry.type === "Polygon") {
      if (Array.isArray(feature.geometry.coordinates[0])) {
        return getPolygonCentroid(feature.geometry.coordinates[0]);
      }
    } else if (feature.geometry.type === "Point") {
      if (Array.isArray(feature.geometry.coordinates) && feature.geometry.coordinates.length >= 2) {
        return [feature.geometry.coordinates[1], feature.geometry.coordinates[0]];
      }
    }
  } catch (error) {
    console.error("Error calculating centroid:", error);
  }
  return [0, 0];
};

const findNearbyFeatures = (
  blockCoord: [number, number],
  featureCollection: any,
  maxDistance: number = 1
): { features: any[]; nearestFeature: any | null } => {
  if (!featureCollection || !featureCollection.features || !blockCoord) {
    return { features: [], nearestFeature: null };
  }
  let nearbyFeatures: any[] = [];
  let nearestFeature = null;
  let minDistance = Infinity;
  if (isNaN(blockCoord[0]) || isNaN(blockCoord[1])) {
    console.error("Invalid block coordinates:", blockCoord);
    return { features: [], nearestFeature: null };
  }
  for (const feature of featureCollection.features) {
    try {
      if (!feature.geometry?.coordinates || feature.geometry.coordinates.length < 2) continue;
      const featureCoord: [number, number] = [
        feature.geometry.coordinates[1],
        feature.geometry.coordinates[0],
      ];
      if (isNaN(featureCoord[0]) || isNaN(featureCoord[1])) continue;
      const distance = calculateDistance(blockCoord, featureCoord);
      if (distance <= maxDistance) {
        nearbyFeatures.push({ ...feature, distance });
      }
      if (distance < minDistance) {
        minDistance = distance;
        nearestFeature = { ...feature, distance };
      }
    } catch (err) {
      console.error("Error processing feature:", err);
      continue;
    }
  }
  nearbyFeatures.sort((a, b) => a.distance - b.distance);
  return { features: nearbyFeatures, nearestFeature };
};

// Components
const ScoreLegend = () => (
  <div className="map-legend">
    <h4>Property Score</h4>
    <div className="legend-item">
      <div className="legend-color" style={{ backgroundColor: "hsl(120, 100%, 25%)" }}></div>
      <div className="legend-label">High Score</div>
    </div>
    <div className="legend-item">
      <div className="legend-color" style={{ backgroundColor: "hsl(60, 100%, 50%)" }}></div>
      <div className="legend-label">Medium Score</div>
    </div>
    <div className="legend-item">
      <div className="legend-color" style={{ backgroundColor: "hsl(0, 100%, 25%)" }}></div>
      <div className="legend-label">Low Score</div>
    </div>
  </div>
);

const AmenityLegend = () => (
  <div className="map-legend">
    <h4>Amenity Markers</h4>
    <div className="legend-item">
      <div className="legend-color" style={{ backgroundColor: "#ff4d4d" }}></div>
      <div className="legend-label">Schools</div>
    </div>
    <div className="legend-item">
      <div className="legend-color" style={{ backgroundColor: "#1f77b4" }}></div>
      <div className="legend-label">MRT Stations</div>
    </div>
    <div className="legend-item">
      <div className="legend-color" style={{ backgroundColor: "#2ca02c" }}></div>
      <div className="legend-label">Clinics</div>
    </div>
    <div className="legend-item">
      <div className="legend-color" style={{ backgroundColor: "#9467bd" }}></div>
      <div className="legend-label">Hawker Centres</div>
    </div>
  </div>
);

const LoadingProgress = ({ debugInfo, progress }: { debugInfo: string; progress: number }) => {
  return (
    <div className="loading-progress">
      <div className="progress-bar-container">
        <div className="progress-bar" style={{ width: `${progress}%` }}></div>
      </div>
      <div className="progress-text">
        {progress === 100 ? "Loading complete" : `${Math.round(progress)}% data`}
      </div>
    </div>
  );
};

const Preference: React.FC = (): JSX.Element => {
  const mapRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const geoJsonLayerRef = useRef<L.GeoJSON | null>(null);
  const amenitiesLayerRef = useRef<L.LayerGroup | null>(null);

  const [isLoading, setIsLoading] = useState(true);
  const [isLoadingResale, setIsLoadingResale] = useState(false);
  const [mapInfo, setMapInfo] = useState({ zoom: 12, center: [1.3271, 103.8198] as [number, number] });
  const [apiData, setApiData] = useState<ApiData | null>(null);
  const [resaleData, setResaleData] = useState<Record<string, ResaleDataItem[]>>({});
  const [apiError, setApiError] = useState<string | null>(null);
  const [debugInfo, setDebugInfo] = useState<string>("Initializing...");
  const [mapInitialized, setMapInitialized] = useState(false);
  const [selectedBlock, setSelectedBlock] = useState<string | null>(null);
  const [dataLoadOptions, setDataLoadOptions] = useState({
    isFullDatasetMode: false,
    maxRecords: 10000,
  });
  const [preferences, setPreferences] = useState<Preferences>({
    mrt_stations: 5,
    hawker_centres: 5,
    schools: 5,
    clinics: 5,
    selectedTowns: [],
  });
  const [factorsData, setFactorsData] = useState<FactorsData>({
    mrt_stations: [],
    hawker_centres: [],
    schools: [],
    clinics: [],
  });
  const [schoolsGeoJSON, setSchoolsGeoJSON] = useState<any>(null);
  const [mrtGeoJSON, setMrtGeoJSON] = useState<any>(null);
  const [clinicsGeoJSON, setClinicsGeoJSON] = useState<any>(null);
  const [hawkerCentresGeoJSON, setHawkerCentresGeoJSON] = useState<any>(null);
  const [blockCentroids, setBlockCentroids] = useState<
    Record<string, { lat: number; lng: number }>
  >({});
  const [scores, setScores] = useState<Record<string, number>>({});
  const [notification, setNotification] = useState("");
  const [dataStatus, setDataStatus] = useState<DataStatus>({
    buildings: { status: "loading", count: 0 },
    resaleData: { status: "loading", count: 0 },
    schools: { status: "loading", count: 0 },
    mrtStations: { status: "loading", count: 0 },
    clinics: { status: "loading", count: 0 },
    hawkerCentres: { status: "loading", count: 0 },
  });
  const [isPreferencesOpen, setIsPreferencesOpen] = useState(false);
  const [isPreferenceMode, setIsPreferenceMode] = useState(false);
  const [showMrtStations, setShowMrtStations] = useState(false);
  const [showSchools, setShowSchools] = useState(false);
  const [showClinics, setShowClinics] = useState(false);
  const [showHawkerCentres, setShowHawkerCentres] = useState(false);
  const [loadingMrtStations, setLoadingMrtStations] = useState(false);
  const [loadingSchools, setLoadingSchools] = useState(false);
  const [loadingClinics, setLoadingClinics] = useState(false);
  const [loadingHawkerCentres, setLoadingHawkerCentres] = useState(false);
  const [favorites, setFavorites] = useState<Record<string, any>>({});

  // Define uniqueTowns
  const uniqueTowns: string[] = Array.from(
    new Set(
      Object.values(resaleData)
        .flatMap((block) => block.map((t) => t.town))
        .filter((town) => town)
    )
  ).sort();

  // Data Fetching Functions
  const fetchApiData = async (): Promise<FetchResult<ApiData | null>> => {
    try {
      setApiError(null);
      setDebugInfo("Fetching building data...");
      const datasetId = "d_16b157c52ed637edd6ba1232e026258d";
      const pollUrl = `https://api-open.data.gov.sg/v1/public/api/datasets/${datasetId}/poll-download`;
      const pollResponse = await fetch(pollUrl);
      if (!pollResponse.ok) throw new Error(`API responded with status: ${pollResponse.status}`);
      const pollJson = await pollResponse.json();
      if (pollJson.code !== 0) throw new Error(pollJson.errMsg);
      const dataUrl = pollJson.data?.url;
      const dataResponse = await fetch(dataUrl);
      if (!dataResponse.ok) throw new Error(`Data API responded with status: ${dataResponse.status}`);
      const data = await dataResponse.json();
      setDebugInfo(`Building data loading with ${data.features?.length || 0} features`);
      return { data, success: true };
    } catch (error: any) {
      console.error("Error fetching API data:", error);
      setApiError(error.message);
      setDebugInfo(`Error: ${error.message}`);
      return { data: null, success: false, error: error.message };
    }
  };

  const getStreetName = (block: string): string => {
    if (resaleData[block] && resaleData[block].length > 0) {
      return resaleData[block][0].street_name || "Unknown Street";
    }
    const feature = apiData?.features?.find(
      (f: { type?: string; geometry: { type?: string; coordinates: number[][][] }; properties: Record<string, any> }) =>
        getBlockNumber(f.properties) === block
    );
    if (feature) {
      const description = feature.properties.Description;
      const streetMatch = description?.match(/STREET_NAME<\/th>\s*<td>([^<]+)<\/td>/i);
      return streetMatch ? streetMatch[1] : "Unknown Street";
    }
    return "Unknown Street";
  };

  const fetchResaleData = async (): Promise<FetchResult<Record<string, ResaleDataItem[]>>> => {
    try {
      setIsLoadingResale(true);
      setDebugInfo("Fetching HDB resale data...");
      const datasetId = "d_8b84c4ee58e3cfc0ece0d773c8ca6abc";
      const recordsPerPage = 1000;
      const maxPages = dataLoadOptions.isFullDatasetMode ? 50 : 5;
      let currentPage = 0;
      let totalRecords = 0;
      let hasMoreData = true;
      const allRecords: ResaleDataItem[] = [];
      let totalExpectedRecords = 0;

      const initialUrl = `https://data.gov.sg/api/action/datastore_search?resource_id=${datasetId}&limit=1`;
      const initialResponse = await fetch(initialUrl);
      if (initialResponse.ok) {
        const initialData = await initialResponse.json();
        if (initialData.success && initialData.result.total) {
          totalExpectedRecords = initialData.result.total;
          setDebugInfo(`Found ${totalExpectedRecords.toLocaleString()} total records to fetch`);
        }
      }

      const pagesToFetch = Math.min(
        maxPages,
        Math.ceil(totalExpectedRecords / recordsPerPage)
      );

      while (hasMoreData && currentPage < pagesToFetch) {
        const offset = currentPage * recordsPerPage;
        const progressPercent = pagesToFetch > 0
          ? Math.round((currentPage / pagesToFetch) * 100)
          : 0;
        setDebugInfo(`Loading data: ${progressPercent}% (page ${currentPage + 1}/${pagesToFetch})`);
        if (currentPage > 0) await new Promise((resolve) => setTimeout(resolve, 200));
        const url = `https://data.gov.sg/api/action/datastore_search?resource_id=${datasetId}&limit=${recordsPerPage}&offset=${offset}&sort=month desc`;
        const response = await fetch(url);
        if (!response.ok) throw new Error(`API responded with status: ${response.status}`);
        const data = await response.json();
        allRecords.push(...data.result.records);
        totalRecords += data.result.records.length;
        currentPage++;
        hasMoreData = data.result.records.length === recordsPerPage &&
                     data.result._links?.next !== undefined &&
                     currentPage < pagesToFetch;
        if (currentPage % 5 === 0) {
          setDebugInfo(`Loaded ${totalRecords.toLocaleString()} records so far`);
        }
      }
      setDebugInfo(`Processing ${allRecords.length.toLocaleString()} records...`);
      const filteredData: Record<string, ResaleDataItem[]> = {};
      allRecords.forEach((record) => {
        if (!filteredData[record.block]) filteredData[record.block] = [];
        filteredData[record.block].push(record);
      });
      setDebugInfo(
        `Loaded ${totalRecords.toLocaleString()} transactions across ${Object.keys(filteredData).length} blocks`
      );
      return { data: filteredData, success: true };
    } catch (error: any) {
      console.error("Error fetching resale data:", error);
      setApiError(`Resale data error: ${error.message}`);
      setDebugInfo(`Resale data error: ${error.message}`);
      return { data: {}, success: false, error: error.message };
    } finally {
      setIsLoadingResale(false);
    }
  };

  const geocodeAddress = async (address: string): Promise<{ lat: number; lng: number } | null> => {
    try {
      const apiKey = process.env.REACT_APP_ONEMAP_API_KEY;
      if (!apiKey || apiKey === "YOUR_API_KEY_HERE") {
        throw new Error("OneMap API key is missing or invalid.");
      }
      const url = `https://www.onemap.gov.sg/api/common/elastic/search?searchVal=${encodeURIComponent(address)}&returnGeom=Y&getAddrDetails=N`;
      const response = await fetch(url, { headers: { Authorization: `Bearer ${apiKey}` } });
      if (!response.ok) throw new Error(`Geocoding failed: ${response.status}`);
      const data = await response.json();
      if (data.found > 0) {
        const result = data.results[0];
        return { lat: parseFloat(result.LATITUDE), lng: parseFloat(result.LONGITUDE) };
      }
      console.warn(`No results for address: "${address}"`);
      return null;
    } catch (error: any) {
      console.error(`Geocoding error for "${address}": ${error.message}`);
      return null;
    }
  };

  const fetchSchools = async (): Promise<FetchResult<Point[]>> => {
    try {
      setLoadingSchools(true);
      const datasetId = "d_688b934f82c1059ed0a6993d2a829089";
      const pollUrl = `https://api-open.data.gov.sg/v1/public/api/datasets/${datasetId}/poll-download`;
      const pollResponse = await fetch(pollUrl);
      if (!pollResponse.ok) throw new Error(`Poll API failed: ${pollResponse.status}`);
      const pollJson = await pollResponse.json();
      if (pollJson.code !== 0) throw new Error(pollJson.errMsg);
      const dataUrl = pollJson.data.url;
      const dataResponse = await fetch(dataUrl);
      if (!dataResponse.ok) throw new Error(`Schools API failed: ${dataResponse.status}`);
      const csvData = await dataResponse.text();
      const parsedData = Papa.parse(csvData, { header: true, skipEmptyLines: true });
      const schoolPromises = parsedData.data.map(async (row: any, index: number) => {
        await new Promise((resolve) => setTimeout(resolve, index * 50));
        const rawAddress = row["address"] || "";
        const cleanedAddress = rawAddress.replace(/\s+/g, " ").trim().toUpperCase();
        let coords = null;
        for (let attempt = 1; attempt <= 3; attempt++) {
          coords = await geocodeAddress(cleanedAddress);
          if (coords) break;
          await new Promise((resolve) => setTimeout(resolve, 1000 * attempt));
        }
        return coords
          ? { name: row["school_name"], address: cleanedAddress, lat: coords.lat, lng: coords.lng }
          : null;
      });
      const schools = await Promise.all(schoolPromises);
      const successfulSchools = schools.filter((s) => s !== null) as Point[];
      return { data: successfulSchools, success: successfulSchools.length > 0 };
    } catch (error: any) {
      console.error("Error fetching schools:", error);
      return { data: [], success: false, error: error.message };
    } finally {
      setLoadingSchools(false);
    }
  };

  const fetchMRTData = async () => {
    try {
      setLoadingMrtStations(true);
      setDebugInfo("Fetching MRT data...");
      const datasetId = "d_b39d3a0871985372d7e1637193335da5";
      const pollUrl = `https://api-open.data.gov.sg/v1/public/api/datasets/${datasetId}/poll-download`;
      const pollResponse = await fetch(pollUrl);
      if (!pollResponse.ok) throw new Error(`Poll API failed: ${pollResponse.status}`);
      const pollJson = await pollResponse.json();
      if (pollJson.code !== 0) throw new Error(pollJson.errMsg);
      const dataUrl = pollJson.data.url;
      const dataResponse = await fetch(dataUrl);
      if (!dataResponse.ok) throw new Error(`MRT API failed: ${dataResponse.status}`);
      const data = await dataResponse.json();

      const features = data.features.map((feature: any) => {
        const stationMatch = feature.properties.Description.match(/<th>STATION_NA<\/th>\s*<td>([^<]+)<\/td>/i);
        const exitMatch = feature.properties.Description.match(/<th>EXIT_CODE<\/th>\s*<td>([^<]+)<\/td>/i);
        const stationName = stationMatch ? stationMatch[1] : "Unknown MRT Station";
        return {
          ...feature,
          properties: {
            ...feature.properties,
            station_name: stationName,
            exit_code: exitMatch ? exitMatch[1] : undefined,
          },
        };
      });

      setMrtGeoJSON({ type: "FeatureCollection", features });

      const points = features
        .map((feature: any) => {
          const [lng, lat] = feature.geometry.coordinates;
          if (isNaN(lat) || isNaN(lng)) return null;
          return { name: feature.properties.station_name, lat, lng } as Point;
        })
        .filter((s: Point | null) => s !== null) as Point[];

      setDebugInfo(`MRT data loading with ${features.length} features`);
      return {
        points: points,
        success: true,
        featuresCount: features.length,
      };
    } catch (error: any) {
      console.error("Error fetching MRT data:", error);
      setApiError(`MRT data error: ${error.message}`);
      setDebugInfo(`MRT data error: ${error.message}`);
      return { points: [], success: false, featuresCount: 0, error: error.message };
    } finally {
      setLoadingMrtStations(false);
    }
  };

  const fetchClinics = async (): Promise<FetchResult<Point[]>> => {
    try {
      setLoadingClinics(true);
      const datasetId = "d_548c33ea2d99e29ec63a7cc9edcccedc";
      const pollUrl = `https://api-open.data.gov.sg/v1/public/api/datasets/${datasetId}/poll-download`;
      const pollResponse = await fetch(pollUrl);
      if (!pollResponse.ok) throw new Error(`Poll API failed: ${pollResponse.status}`);
      const pollJson = await pollResponse.json();
      if (pollJson.code !== 0) throw new Error(pollJson.errMsg);
      const fetchUrl = pollJson.data.url;
      const dataResponse = await fetch(fetchUrl);
      if (!dataResponse.ok) throw new Error(`Clinics API failed: ${dataResponse.status}`);
      const data = await dataResponse.json();
      const clinics = data.features.map((feature: any) => {
        const clinicName =
          feature.properties.Description.match(/<th>HCI_NAME<\/th>\s*<td>([^<]+)<\/td>/i)?.[1] ||
          "Unknown Clinic";
        return { ...feature, properties: { ...feature.properties, clinic_name: clinicName } };
      });
      setClinicsGeoJSON({ ...data, features: clinics });
      const points = clinics
        .map((feature: any) => {
          const [lng, lat] = feature.geometry.coordinates;
          if (isNaN(lat) || isNaN(lng)) return null;
          return { name: feature.properties.clinic_name, lat, lng } as Point;
        })
        .filter((c: Point | null) => c !== null) as Point[];
      return { data: points, success: true };
    } catch (error: any) {
      console.error("Error fetching clinics:", error);
      return { data: [], success: false, error: error.message };
    } finally {
      setLoadingClinics(false);
    }
  };

  const fetchHawkerCentres = async (): Promise<FetchResult<Point[]>> => {
    try {
      setLoadingHawkerCentres(true);
      const datasetId = "d_a57a245b3cf3ec76ad36d55393a16e97";
      const pollUrl = `https://api-open.data.gov.sg/v1/public/api/datasets/${datasetId}/poll-download`;
      const pollResponse = await fetch(pollUrl);
      if (!pollResponse.ok) throw new Error(`Poll API failed: ${pollResponse.status}`);
      const pollJson = await pollResponse.json();
      if (pollJson.code !== 0) throw new Error(pollJson.errMsg);
      const fetchUrl = pollJson.data.url;
      const dataResponse = await fetch(fetchUrl);
      if (!dataResponse.ok) throw new Error(`Hawker API failed: ${dataResponse.status}`);
      const data = await dataResponse.json();
      const hawkerCentres = data.features.map((feature: any) => {
        const hawkerName =
          feature.properties.Description.match(/<th>NAME_OF_CENTRE<\/th>\s*<td>([^<]+)<\/td>/i)?.[1] ||
          "Unknown Hawker Centre";
        return { ...feature, properties: { ...feature.properties, hawker_name: hawkerName } };
      });
      setHawkerCentresGeoJSON({ ...data, features: hawkerCentres });
      const points = hawkerCentres
        .map((feature: any) => {
          const [lng, lat] = feature.geometry.coordinates;
          if (isNaN(lat) || isNaN(lng)) return null;
          return { name: feature.properties.hawker_name, lat, lng } as Point;
        })
        .filter((h: Point | null) => h !== null) as Point[];
      return { data: points, success: true };
    } catch (error: any) {
      console.error("Error fetching hawker centres:", error);
      return { data: [], success: false, error: error.message };
    } finally {
      setLoadingHawkerCentres(false);
    }
  };
  // Calculate overall loading progress
  const totalDatasets = 5;
  const completedDatasets = [
    isLoadingResale,
    loadingMrtStations,
    loadingSchools,
    loadingClinics,
    loadingHawkerCentres,
  ].filter((state) => !state).length;
  const progress = (completedDatasets / totalDatasets) * 100;

  const loadAllData = async (map: L.Map) => {
    try {
      setDebugInfo("Loading map and resale data...");
      const [
        buildingResult,
        resaleResult,
      ] = await Promise.all([
        fetchApiData().then((result) => {
          setDataStatus((prev) => ({
            ...prev,
            buildings: { status: result.success ? "success" : "error", count: result.data?.features?.length || 0, error: result.error },
          }));
          return result;
        }),
        fetchResaleData().then((result) => {
          setDataStatus((prev) => ({
            ...prev,
            resaleData: { status: result.success ? "success" : "error", count: Object.keys(result.data).length, error: result.error },
          }));
          return result;
        }),
      ]);

      setApiData(buildingResult.data);
      setResaleData(resaleResult.data);

      if (buildingResult.data?.features) {
        const centroids: Record<string, { lat: number; lng: number }> = {};
        buildingResult.data.features.forEach((feature: any) => {
          const blockNumber = getBlockNumber(feature.properties);
          if (blockNumber) {
            const centroid = getBlockCentroid(feature);
            centroids[blockNumber] = { lat: centroid[0], lng: centroid[1] };
          }
        });
        setBlockCentroids(centroids);
      }

      // Only try to add GeoJSON if the map is properly initialized
      if (map && mapInitialized && buildingResult.data) {
        addGeoJsonToMap(map, buildingResult.data, resaleResult.data);
        map.fitBounds([[1.15, 103.6], [1.5, 104.1]]);
      }
      setDebugInfo("Initial data loaded successfully");
    } catch (error: any) {
      console.error("Error loading initial data:", error);
      setDebugInfo(`Initial data loading error: ${error.message}`);
    } finally {
      setIsLoading(false);
    }
  };

  const toggleMrtStations = () => {
    setShowMrtStations((prev) => !prev);
  };

  const toggleSchools = () => {
    setShowSchools((prev) => !prev);
  };

  const toggleClinics = () => {
    setShowClinics((prev) => !prev);
  };

  const toggleHawkerCentres = () => {
    setShowHawkerCentres((prev) => !prev);
  };

  // Map Functions
  const getBlockNumber = (properties: Record<string, any>): string | null =>
    properties.BLK_NO ||
    (properties.Description?.match(/BLK_NO<\/th>\s*<td>([^<]+)<\/td>/)?.[1]?.trim()) ||
    null;

  const getBlockStyle = (feature: any) => {
    const blockNumber = getBlockNumber(feature.properties);
    const score = blockNumber && scores[blockNumber] && isPreferenceMode ? scores[blockNumber] : 0;
    if (!isPreferenceMode) {
      return {
        color: '#666',
        weight: 1,
        opacity: 0.8,
        fillColor: '#999',
        fillOpacity: 0.4,
      };
    }
    let color;
    if (score < 0.33) {
      color = 'hsl(0, 100%, 25%)'; // Dark Red == low scores
    } else if (score < 0.66) {
      color = 'hsl(60, 100%, 50%)'; // Bright Yellow == medium scores
    } else {
      color = 'hsl(120, 100%, 25%)'; // Dark Green == high scores
    }
    return {
      color: color,
      weight: 1,
      opacity: 0.8,
      fillColor: color,
      fillOpacity: 0.8,
    };
  };

  const getPopupContent = (feature: any, blockResaleData: ResaleDataItem[] | undefined) => {
    const blockNumber = getBlockNumber(feature.properties);
    let popupContent = '<div class="custom-popup">';
    
    popupContent += `<h3>Block ${blockNumber || 'Unknown'}</h3>`;
    
    if (blockNumber) {
      if (blockResaleData && blockResaleData.length > 0) {
        let totalPrice = 0;
        blockResaleData.forEach((item: ResaleDataItem) => {
          totalPrice += Number(item.resale_price);
        });
        const averagePrice = Math.round(totalPrice / blockResaleData.length);
        
        popupContent += `<h4>Resale Transactions (${blockResaleData.length})</h4>`;
        popupContent += `<p>Average price: $${averagePrice.toLocaleString()}</p>`;
        
        const sortedData = [...blockResaleData].sort((a, b) => 
          new Date(b.month).getTime() - new Date(a.month).getTime()
        );
        
        const recentTransactions = sortedData.slice(0, 3);
        popupContent += '<table class="resale-data">';
        popupContent += '<tr><th>Date</th><th>Type</th><th>Price</th></tr>';
        
        recentTransactions.forEach(transaction => {
          popupContent += `<tr>
            <td>${formatDate(transaction.month)}</td>
            <td>${transaction.flat_type}</td>
            <td>$${transaction.resale_price.toLocaleString()}</td>
          </tr>`;
        });
        
        popupContent += '</table>';
        
        // Replace the "View All Details" button with "Add to Favourites" button
        const isFavorite = blockNumber in favorites;
        popupContent += `<button class="view-details-btn favorite-btn ${isFavorite ? 'active' : ''}" onclick="window.toggleFavoriteFromMap('${blockNumber}')">
          ${isFavorite ? 'Remove from Favorites' : 'Add to Favorites'}
        </button>`;
      } else {
        popupContent += '<p>No resale data available for this block</p>';
      }
      
      if (scores[blockNumber]) {
        popupContent += `<p><strong>Preference Score:</strong> ${scores[blockNumber].toFixed(2)}</p>`;
      }
    }
    
    popupContent += '</div>';
    return popupContent;
  };

  const addGeoJsonToMap = (map: L.Map, data: ApiData, blockToResaleData: Record<string, ResaleDataItem[]>) => {
    if (!map || !data || !data.features || !mapInitialized) return;
    
    try {
      if (geoJsonLayerRef.current) {
        geoJsonLayerRef.current.remove();
      }
      
      // Add the toggleFavorite function to the window object so it can be called from the popup
      window.toggleFavoriteFromMap = (blockNumber: string) => {
        const blockData = blockToResaleData[blockNumber];
        if (blockData && blockData.length > 0) {
          const transaction = blockData[0]; // Use the first transaction as last transaction
          toggleFavorite(blockNumber, transaction.street_name, transaction);
          
          // Force refresh the popup content to update the button text
          if (geoJsonLayerRef.current) {
            geoJsonLayerRef.current.eachLayer((layer: any) => {
              const feature = layer.feature;
              if (feature && getBlockNumber(feature.properties) === blockNumber) {
                const newContent = getPopupContent(feature, blockToResaleData[blockNumber]);
                if (layer._popup) {
                  layer._popup.setContent(newContent);
                }
              }
            });
          }
        } else {
          // If no transaction data is available, just use the block number
          toggleFavorite(blockNumber, getStreetName(blockNumber));
        }
      };
      
      window.showBlockDetail = (blockNumber: string) => setSelectedBlock(blockNumber);
      
      const geoJsonLayer = L.geoJSON(data as GeoJsonObject, {
        style: getBlockStyle,
        onEachFeature: (feature, layer) => {
          const blockNumber = getBlockNumber(feature.properties);
          const blockResaleData = blockNumber ? blockToResaleData[blockNumber] : undefined;
          const content = getPopupContent(feature, blockResaleData);
          layer.bindPopup(content);
          layer.on('click', () => blockNumber && setSelectedBlock(blockNumber));
        }
      });
      
      geoJsonLayerRef.current = geoJsonLayer;
      geoJsonLayer.addTo(map);
      setDebugInfo(`Added ${data.features.length} features to map`);
    } catch (error) {
      console.error("Error adding GeoJSON to map:", error);
      setDebugInfo(`Error adding GeoJSON layer: ${error}`);
    }
  };

  const addAmenitiesToMap = (map: L.Map) => {
    if (!map) return;
    if (amenitiesLayerRef.current) {
      amenitiesLayerRef.current.remove();
    }
    amenitiesLayerRef.current = L.layerGroup().addTo(map);

    const addLayer = (geojson: any, color: string, nameKey: string, onEach: (f: any, l: L.Layer) => void) => {
      if (geojson) {
        L.geoJSON(geojson, {
          pointToLayer: (_feature, latlng) => L.circleMarker(latlng, { radius: 5, color, fillColor: color, fillOpacity: 0.8, weight: 1 }),
          onEachFeature: onEach,
        }).addTo(amenitiesLayerRef.current!);
      }
    };

    if (showSchools && schoolsGeoJSON) {
      addLayer(schoolsGeoJSON, "#ff4d4d", "school_name", (feature, layer) => {
        const schoolName = feature.properties.school_name;
        layer.bindPopup(`<strong>${schoolName}</strong>`);
      });
    }

    if (showMrtStations && mrtGeoJSON) {
      addLayer(mrtGeoJSON, "#1f77b4", "station_name", (feature, layer) => {
        const stationName = feature.properties.station_name;
        layer.bindPopup(`<strong>${stationName}</strong>`);
      });
    }

    if (showClinics && clinicsGeoJSON) {
      addLayer(clinicsGeoJSON, "#2ca02c", "clinic_name", (feature, layer) => {
        const clinicName = feature.properties.clinic_name;
        layer.bindPopup(`<strong>${clinicName}</strong>`);
      });
    }

    if (showHawkerCentres && hawkerCentresGeoJSON) {
      addLayer(hawkerCentresGeoJSON, "#9467bd", "hawker_name", (feature, layer) => {
        const hawkerName = feature.properties.hawker_name;
        layer.bindPopup(`<strong>${hawkerName}</strong>`);
      });
    }
  };

  // Scoring Calculation
  const computeScores = () => {
    if (!Object.keys(blockCentroids).length) {
      setNotification("Cannot compute scores: Missing data.");
      return;
    }

    const newScores: Record<string, number> = {};
    const maxDistance = 5000;

    Object.keys(blockCentroids).forEach((block) => {
      const centroid = blockCentroids[block];
      const distances: Record<string, number> = {};
      const distanceFactors: (keyof FactorsData)[] = ["mrt_stations", "hawker_centres", "schools", "clinics"];

      distanceFactors.forEach((factor) => {
        const points = factorsData[factor];
        distances[factor] = points.length
          ? Math.min(...points.map((p) => turf.distance(turf.point([centroid.lng, centroid.lat]), turf.point([p.lng, p.lat]), { units: "meters" })))
          : maxDistance;
      });

      let score = 0;
      distanceFactors.forEach((factor) => {
        const importance = preferences[factor];
        const distance = distances[factor];
        const normalizedDistance = Math.max(0, 1 - distance / maxDistance);
        const weightedDistance = Math.pow(normalizedDistance, 2);
        score += weightedDistance * importance;
      });

      newScores[block] = score;
    });

    const rawScoresArray = Object.values(newScores);
    const minScore = rawScoresArray.length > 0 ? Math.min(...rawScoresArray) : 0;
    const maxScore = rawScoresArray.length > 0 ? Math.max(...rawScoresArray) : 1;
    const scoreRange = maxScore - minScore;

    if (scoreRange > 0) {
      Object.keys(newScores).forEach((block) => {
        newScores[block] = (newScores[block] - minScore) / scoreRange;
      });
    } else {
      Object.keys(newScores).forEach((block) => {
        newScores[block] = 0;
      });
    }

    setScores(newScores);
  };

  // UI Handlers (View)
  const toggleDataLoadMode = () => {
    setDataLoadOptions((prev) => ({ ...prev, isFullDatasetMode: !prev.isFullDatasetMode }));
  };

  const handlePreferenceChange = (factor: keyof Preferences, value: string) => {
    setPreferences((prev) => ({ ...prev, [factor]: Number(value) }));
  };

  const applyPreferences = async () => {
    try {
      computeScores();
      setIsPreferenceMode(true);
      setNotification("Preferences applied successfully. Scores updated and top recommendations generated.");
      setTimeout(() => setNotification(""), 3000);
    } catch (error: any) {
      console.error("Error applying preferences:", error);
      setNotification(`Failed to apply preferences: ${error.message}`);
    }
  };

  const removePreferences = () => {
    setPreferences({
      mrt_stations: 5,
      hawker_centres: 5,
      schools: 5,
      clinics: 5,
      selectedTowns: [],
    });
    setScores({});
    setIsPreferenceMode(false);
    setNotification("Preferences removed. Map reset to default view.");
    setTimeout(() => setNotification(""), 3000);
  };

  const refreshData = async () => {
    if (mapInstanceRef.current && mapInitialized) await loadAllData(mapInstanceRef.current);
  };

  // Load favorites when the component mounts
  useEffect(() => {
    const loadFavorites = async () => {
      try {
        const userFavorites = await getUserFavorites();
        setFavorites(userFavorites);
      } catch (error) {
        console.error('Error loading favorites:', error);
      }
    };
    
    loadFavorites();
  }, []);

  // Implement the toggleFavorite function within the component
  const toggleFavorite = async (blockNumber: string, streetName: string, lastTransaction?: ResaleDataItem) => {
    try {
      const updatedFavorites = await toggleFavoriteService(blockNumber, streetName, lastTransaction);
      setFavorites(updatedFavorites);
      setNotification(blockNumber in updatedFavorites ? 
        `Block ${blockNumber} added to favorites!` : 
        `Block ${blockNumber} removed from favorites.`);
      setTimeout(() => setNotification(""), 3000);
    } catch (error: any) {
      console.error("Error toggling favorite:", error);
      setNotification(`Error: ${error.message}`);
      setTimeout(() => setNotification(""), 3000);
    }
  };

  // Effects
  useEffect(() => {
    let isMounted = true;

    const initApp = async () => {
      try {
        setIsLoading(true);
        setDebugInfo("Loading map...");
        await initializeMap();
      } catch (error: any) {
        console.error("App initialization error:", error);
        setDebugInfo(`Initialization error: ${error.message}`);
        setIsLoading(false);
      }
    };

    initApp();

    return () => {
      isMounted = false;
      if (mapInstanceRef.current) {
        try {
          if (geoJsonLayerRef.current) {
            geoJsonLayerRef.current.remove();
          }
          if (amenitiesLayerRef.current) {
            amenitiesLayerRef.current.remove();
          }
          mapInstanceRef.current.remove();
          window.showBlockDetail = undefined;
        } catch (error) {
          console.error("Error cleaning up map:", error);
        }
      }
    };
  }, []);

  useEffect(() => {
    if (mapInstanceRef.current && apiData) {
      // Check if map is properly initialized before adding layers
      if (mapInitialized) {
        addGeoJsonToMap(mapInstanceRef.current, apiData, resaleData);
      }
    }
  }, [scores, isPreferenceMode, apiData, resaleData, mapInitialized]);

  useEffect(() => {
    const loadAmenityData = async () => {
      if (showMrtStations && !mrtGeoJSON && mapInitialized) {
        setLoadingMrtStations(true);
        const result = await fetchMRTData();
        setDataStatus((prev) => ({
          ...prev,
          mrtStations: { status: result.success ? "success" : "error", count: result.featuresCount, error: result.error },
        }));
        setFactorsData((prev) => ({ ...prev, mrt_stations: result.points }));
        setLoadingMrtStations(false);
      }
      if (showSchools && !schoolsGeoJSON && mapInitialized) {
        setLoadingSchools(true);
        const result = await fetchSchools();
        setDataStatus((prev) => ({
          ...prev,
          schools: { status: result.success ? "success" : "error", count: result.data.length, error: result.error },
        }));
        setFactorsData((prev) => ({ ...prev, schools: result.data }));
        const schoolsGeoJSONData = {
          type: "FeatureCollection",
          features: result.data.map((school) => ({
            type: "Feature",
            geometry: { type: "Point", coordinates: [school.lng, school.lat] },
            properties: { school_name: school.name, address: school.address },
          })),
        };
        setSchoolsGeoJSON(schoolsGeoJSONData);
        setLoadingSchools(false);
      }
      if (showClinics && !clinicsGeoJSON && mapInitialized) {
        setLoadingClinics(true);
        const result = await fetchClinics();
        setDataStatus((prev) => ({
          ...prev,
          clinics: { status: result.success ? "success" : "error", count: result.data.length, error: result.error },
        }));
        setFactorsData((prev) => ({ ...prev, clinics: result.data }));
        const clinicsGeoJSONData = {
          type: "FeatureCollection",
          features: result.data.map((clinic) => ({
            type: "Feature",
            geometry: { type: "Point", coordinates: [clinic.lng, clinic.lat] },
            properties: { clinic_name: clinic.name },
          })),
        };
        setClinicsGeoJSON(clinicsGeoJSONData);
        setLoadingClinics(false);
      }
      if (showHawkerCentres && !hawkerCentresGeoJSON && mapInitialized) {
        setLoadingHawkerCentres(true);
        const result = await fetchHawkerCentres();
        setDataStatus((prev) => ({
          ...prev,
          hawkerCentres: { status: result.success ? "success" : "error", count: result.data.length, error: result.error },
        }));
        setFactorsData((prev) => ({ ...prev, hawker_centres: result.data }));
        const hawkerCentresGeoJSONData = {
          type: "FeatureCollection",
          features: result.data.map((hawker) => ({
            type: "Feature",
            geometry: { type: "Point", coordinates: [hawker.lng, hawker.lat] },
            properties: { hawker_name: hawker.name },
          })),
        };
        setHawkerCentresGeoJSON(hawkerCentresGeoJSONData);
        setLoadingHawkerCentres(false);
      }
    };

    loadAmenityData();
  }, [showMrtStations, showSchools, showClinics, showHawkerCentres, mapInitialized]);

  useEffect(() => {
    if (mapInstanceRef.current) {
      addAmenitiesToMap(mapInstanceRef.current);
    }
  }, [mrtGeoJSON, schoolsGeoJSON, clinicsGeoJSON, hawkerCentresGeoJSON, showMrtStations, showSchools, showClinics, showHawkerCentres]);

  // Render Functions
  const renderBlockDetails = () => {
    if (!selectedBlock || !resaleData[selectedBlock]) return null;
    const blockTransactions = resaleData[selectedBlock];
  
    let totalPrice = 0;
    blockTransactions.forEach(item => {
      totalPrice += Number(item.resale_price);
    });
    const averagePrice = blockTransactions.length > 0 
      ? Math.round(totalPrice / blockTransactions.length) 
      : 0;
  
    const blockFeature = apiData?.features?.find(f => 
      getBlockNumber(f.properties) === selectedBlock
    );
    const blockCoord = blockFeature ? getBlockCentroid(blockFeature) : null;
  
    const nearbyAmenities: {
      mrt: Array<{ properties: { station_name: string }; distance: number }>;
      schools: Array<{ properties: { school_name: string }; distance: number }>;
      clinics: Array<{ properties: { clinic_name: string }; distance: number }>;
      hawkers: Array<{ properties: { hawker_name: string }; distance: number }>;
    } = {
      mrt: [],
      schools: [],
      clinics: [],
      hawkers: []
    };
  
    if (blockCoord && !isNaN(blockCoord[0]) && !isNaN(blockCoord[1])) {
      nearbyAmenities.mrt = mrtGeoJSON ? findNearbyFeatures(blockCoord, mrtGeoJSON, 3).features : [];
      nearbyAmenities.schools = schoolsGeoJSON ? findNearbyFeatures(blockCoord, schoolsGeoJSON, 3).features : [];
      nearbyAmenities.clinics = clinicsGeoJSON ? findNearbyFeatures(blockCoord, clinicsGeoJSON, 3).features : [];
      nearbyAmenities.hawkers = hawkerCentresGeoJSON ? findNearbyFeatures(blockCoord, hawkerCentresGeoJSON, 3).features : [];
    }
  
    return (
      <div className="block-details-panel">
        <div className="panel-header">
          <h3>Block {selectedBlock} Transactions</h3>
          <button className="close-btn" onClick={() => setSelectedBlock(null)}>×</button>
        </div>
        
        <div className="panel-content">
          <div className="summary-stats">
            <div className="stat-item">
              <div className="stat-value">{blockTransactions.length}</div>
              <div className="stat-label">Transactions</div>
            </div>
            <div className="stat-item">
              <div className="stat-value">
                ${averagePrice.toLocaleString()}
              </div>
              <div className="stat-label">Avg. Price</div>
            </div>
            {nearbyAmenities.mrt.length > 0 && (
              <div className="stat-item mrt-stat">
                <div className="stat-value">
                  {nearbyAmenities.mrt.length}
                </div>
                <div className="stat-label">
                  MRT Exit{nearbyAmenities.mrt.length === 1 ? '' : 's'} within 3km
                </div>
              </div>
            )}
          </div>
  
          {Object.keys(nearbyAmenities).length > 0 && (
            <div className="nearby-amenities">
              <h4>Nearby Amenities (within 3km)</h4>
              {nearbyAmenities.mrt.length > 0 && (
                <div>
                  <h5>MRT Stations</h5>
                  <ul>
                    {nearbyAmenities.mrt.slice(0, 3).map((mrt, index) => (
                      <li key={index}>
                        {mrt.properties.station_name} ({(mrt.distance * 1000).toFixed(0)}m)
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {nearbyAmenities.schools.length > 0 && (
                <div>
                  <h5>Schools</h5>
                  <ul>
                    {nearbyAmenities.schools.slice(0, 3).map((school, index) => (
                      <li key={index}>
                        {school.properties.school_name} ({(school.distance * 1000).toFixed(0)}m)
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {nearbyAmenities.clinics.length > 0 && (
                <div>
                  <h5>Clinics</h5>
                  <ul>
                    {nearbyAmenities.clinics.slice(0, 3).map((clinic, index) => (
                      <li key={index}>
                        {clinic.properties.clinic_name} ({(clinic.distance * 1000).toFixed(0)}m)
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {nearbyAmenities.hawkers.length > 0 && (
                <div>
                  <h5>Hawker Centres</h5>
                  <ul>
                    {nearbyAmenities.hawkers.slice(0, 3).map((hawker, index) => (
                      <li key={index}>
                        {hawker.properties.hawker_name} ({(hawker.distance * 1000).toFixed(0)}m)
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
  
          <div className="transaction-list">
            <table>
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Flat Type</th>
                  <th>Price</th>
                </tr>
              </thead>
              <tbody>
                {[...blockTransactions]
                  .sort((a, b) => new Date(b.month).getTime() - new Date(a.month).getTime())
                  .map((transaction, idx) => (
                    <tr key={idx}>
                      <td>{formatDate(transaction.month)}</td>
                      <td>{transaction.flat_type}</td>
                      <td>${transaction.resale_price.toLocaleString()}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  };

  // Move initializeMap inside the component to access the refs and state variables
  const initializeMap = async () => {
    try {
      if (!mapRef.current) {
        setDebugInfo("Error: Map container ref not available");
        return null;
      }
      
      if (mapInstanceRef.current) {
        mapInstanceRef.current.remove();
        mapInstanceRef.current = null;
      }
      
      const map = L.map(mapRef.current, {
        center: L.latLng(mapInfo.center[0], mapInfo.center[1]),
        zoom: mapInfo.zoom,
        minZoom: 11,
        maxZoom: 18,
        attributionControl: false,
        zoomControl: false,
      });
      mapInstanceRef.current = map;
      
      L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
        attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      }).addTo(map);
      
      L.control.attribution({ position: "bottomright" }).addTo(map);
      L.control.zoom({ position: "topright" }).addTo(map);
      L.control.scale({ position: "bottomright", metric: true }).addTo(map);
      
      map.on("zoomend moveend", () => {
        setMapInfo({ zoom: map.getZoom(), center: [map.getCenter().lat, map.getCenter().lng] });
      });
      
      setMapInitialized(true);
      setDebugInfo("Map initialized successfully");
      await loadAllData(map);
      return map;
    } catch (error: any) {
      console.error("Error initializing map:", error);
      setDebugInfo(`Map initialization error: ${error.message}`);
      setIsLoading(false);
      return null;
    }
  };

  return (
    <div className="map-page-container">
      <Navigation />
      <div className="map-container">
        <span className="map-tab">Map</span>
        <span className="insights-tab">Insights</span>
        <span className="favourites-tab">Favourites</span>
        <img src={`${process.env.PUBLIC_URL}/images/snp_circle_logo.png`} width="210" height="210" className="preference-snp-circle-logo"/>
        <div className="inner-map-container">
          <div className="header-section">
            <h1>HDB Preference Map</h1>
            {/* Preferences Panel */}
            <div className="preferences-panel">
              <button
                className="toggle-preferences-btn"
                onClick={() => setIsPreferencesOpen(!isPreferencesOpen)}
              >
                {isPreferencesOpen ? "Hide Preferences" : "Set Preferences"}
                <span className="toggle-icon">{isPreferencesOpen ? "▲" : "▼"}</span>
              </button>
              {isPreferencesOpen && (
                <div className="preferences-content">
                  <h2>Customize Your Preferences</h2>
                  <p className="preferences-subtitle">Adjust sliders (0–10) and select towns to refine your map.</p>
                  <div className="preference-item">
                    <label>Select Towns</label>
                    <select
                      multiple
                      value={preferences.selectedTowns}
                      onChange={(e) => {
                        const selected = Array.from(e.target.selectedOptions, (option) => option.value);
                        setPreferences((prev) => ({ ...prev, selectedTowns: selected }));
                      }}
                    >
                      {uniqueTowns.map((town: string) => (
                        <option key={town} value={town}>{town}</option>
                      ))}
                    </select>
                  </div>
                  {Object.entries(preferences)
                    .filter(([factor]) => {
                      if (factor === "selectedTowns") return false;
                      if (factor === "mrt_stations" && !showMrtStations) return false;
                      if (factor === "schools" && !showSchools) return false;
                      if (factor === "clinics" && !showClinics) return false;
                      if (factor === "hawker_centres" && !showHawkerCentres) return false;
                      return true;
                    })
                    .map(([factor, value]) => (
                      <div key={factor} className="preference-item slider-item">
                        <label>{factor.replace("_", " ").replace(/\b\w/g, (c) => c.toUpperCase())}</label>
                        <div className="slider-container">
                          <input
                            type="range"
                            min="0"
                            max="10"
                            value={value as number}
                            onChange={(e) => handlePreferenceChange(factor as keyof Preferences, e.target.value)}
                          />
                          <span className="slider-value">{value}</span>
                        </div>
                      </div>
                    ))}
                  <div className="preferences-actions">
                    <button className="apply-btn" onClick={applyPreferences}>
                      Apply Preferences
                    </button>
                    <button className="remove-btn" onClick={removePreferences}>
                      Remove Preferences
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Amenity Toggles */}
          <div className="amenity-toggles" >
            <div className="amenity-toggle">
              <label className="toggle-switch">
                <input
                  type="checkbox"
                  checked={showMrtStations}
                  onChange={toggleMrtStations}
                  disabled={isLoading || loadingMrtStations}
                />
                <span className="toggle-slider"></span>
              </label>
              <span className="toggle-label">
                {showMrtStations ? "Show MRT Stations" : "Show MRT Stations"}
              </span>
            </div>
            <div className="amenity-toggle">
              <label className="toggle-switch">
                <input
                  type="checkbox"
                  checked={showSchools}
                  onChange={toggleSchools}
                  disabled={isLoading || loadingSchools}
                />
                <span className="toggle-slider"></span>
              </label>
              <span className="toggle-label">
                {showSchools ? "Show Schools" : "Show Schools"}
              </span>
            </div>
            <div className="amenity-toggle">
              <label className="toggle-switch">
                <input
                  type="checkbox"
                  checked={showClinics}
                  onChange={toggleClinics}
                  disabled={isLoading || loadingClinics}
                />
                <span className="toggle-slider"></span>
              </label>
              <span className="toggle-label">
                {showClinics ? "Show Clinics" : "Show Clinics"}
              </span>
            </div>
            <div className="amenity-toggle">
              <label className="toggle-switch">
                <input
                  type="checkbox"
                  checked={showHawkerCentres}
                  onChange={toggleHawkerCentres}
                  disabled={isLoading || loadingHawkerCentres}
                />
                <span className="toggle-slider"></span>
              </label>
              <span className="toggle-label">
                {showHawkerCentres ? "Show Hawker Centres" : "Show Hawker Centres"}
              </span>
            </div>
          </div>

          {/* Recommendations */}
          {Object.keys(scores).length > 0 && (
            <div className="recommendations">
              <h2>Top Recommendations</h2>
              <ul>
                {Object.entries(scores)
                  .filter(([block]) => {
                    if (preferences.selectedTowns.length === 0) return true;
                    const transactions = resaleData[block];
                    return transactions?.length && preferences.selectedTowns.includes(transactions[0]?.town);
                  })
                  .sort(([, a], [, b]) => b - a)
                  .slice(0, 5)
                  .map(([block, score]) => (
                    <li key={block}>
                      <span className="block-name">Block {block}</span>
                      <span className="block-street">{getStreetName(block)}</span>
                      <span className="block-score">Score: {score.toFixed(2)}</span>
                    </li>
                  ))}
              </ul>
            </div>
          )}

          {/* Notification */}
          {notification && (
            <div className="notification">
              {notification}
            </div>
          )}

          {/* Map Status */}
          {/* <div className="map-status">
            {isLoading && <div className="loading-indicator">Loading map and data...</div>}
            {apiError && <div className="error-message">{apiError}</div>}
            <p className="debug-info">Status: {debugInfo}</p>
            {Object.keys(dataStatus).length > 0 && (
              <div className="data-load-status">
                <h4>Datasets Loaded</h4>
                <ul>
                  {Object.entries(dataStatus).map(([key, status]) => (
                    <li key={key}>
                      <span className="dataset-key">{key.replace(/([A-Z])/g, " $1").replace(/^./, (str) => str.toUpperCase())}:</span>
                      <span className={`dataset-status ${status.status}`}>
                        {status.status === "loading" && "Loading..."}
                        {status.status === "success" && `${status.count} items`}
                        {status.status === "error" && `Failed${status.error ? ` (${status.error})` : ""}`}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div> */}

          {/* Data Load Options */}
          <div className="data-load-options">
            <label className="toggle-switch">
              <input
                type="checkbox"
                checked={dataLoadOptions.isFullDatasetMode}
                onChange={toggleDataLoadMode}
                disabled={isLoadingResale}
              />
              <span className="toggle-slider"></span>
            </label>
            <span className="toggle-label">
              {dataLoadOptions.isFullDatasetMode ? "Full Dataset Mode" : "Fast Mode"}
            </span>
          </div>

          {/* Loading Progress */}
          {(isLoadingResale || loadingMrtStations || loadingSchools || loadingClinics || loadingHawkerCentres) && (
            <LoadingProgress debugInfo={debugInfo} progress={progress} />
          )}

          {/* Map and Block Details Container */}
          <div className="map-and-details-wrapper">
            <div
              ref={mapRef}
              className="map-view"
              style={{
                height: "500px",
                width: "100%",
                border: "1px solid #ddd",
                borderRadius: "8px",
              }}
            />
            {renderBlockDetails()}
          </div>

          {/* Map Info */}
          {/* <div className="map-info">
            {!isLoading && (
              <>
                <p>Zoom Level: {mapInfo.zoom}</p>
                <p>Center: {mapInfo.center[0].toFixed(4)}, {mapInfo.center[1].toFixed(4)}</p>
              </>
            )}
            {apiData?.features && <p>Buildings: {apiData.features.length} available</p>}
            {showMrtStations && mrtGeoJSON && <p>MRT Stations: {mrtGeoJSON.features?.length || 0} displayed</p>}
            {showSchools && schoolsGeoJSON && <p>Schools: {schoolsGeoJSON.features?.length || 0} displayed</p>}
            {showClinics && clinicsGeoJSON && <p>Clinics: {clinicsGeoJSON.features?.length || 0} displayed</p>}
            {showHawkerCentres && hawkerCentresGeoJSON && <p>Hawker Centres: {hawkerCentresGeoJSON.features?.length || 0} displayed</p>}
          </div> */}

          {/* Data Panels */}
          {Object.keys(resaleData).length > 0 && !isLoadingResale && (
            <div className="data-panels">
              <div className="data-info-panel">
                <h3>HDB Resale Statistics</h3>
                <p><strong>Total Blocks:</strong> {Object.keys(resaleData).length}</p>
                <p><strong>Total Transactions:</strong> {Object.values(resaleData).reduce((acc, blockData) => acc + blockData.length, 0).toLocaleString()}</p>
              </div>
              <div className="legends-container">
                <ScoreLegend />
                <AmenityLegend />
              </div>
            </div>
          )}

          {/* Block Details
          {renderBlockDetails()} */}

          {/* Map Controls */}
          <div className="map-controls">
            <button
              onClick={refreshData}
              disabled={isLoading || !mapInitialized || isLoadingResale}
            >
              {isLoadingResale ? "Loading Data..." : "Refresh Data"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default Preference;