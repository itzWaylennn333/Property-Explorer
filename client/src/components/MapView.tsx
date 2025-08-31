import React, { useEffect, useRef, useState, useCallback } from 'react';
import Navigation from './Navigation';
import '../styles/MapView.css';

declare global {
  interface Window {
    L: any;
    showBlockDetail?: (blockNumber: string) => void;
    omnivore?: any;
  }
}

interface ApiData {
  type?: string;
  features?: Array<{
    type?: string;
    geometry: {
      type?: string;
      coordinates: number[] | number[][] | number[][][] | number[][][][];
    };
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

interface ResaleDataResponse {
  success: boolean;
  result: {
    records: ResaleDataItem[];
    total: number;
    _links: {
      start: string;
      next: string;
    };
  };
}

interface MrtExitDataResponse {
  code: number;
  data?: {
    url: string;
  };
  errMsg?: string;
}

interface MrtExitFeature {
  type: string;
  properties: {
    Name: string;
    Description: string;
    station_name?: string;
    exit_code?: string;
  };
  geometry: {
    type: string;
    coordinates: number[];
  }
}

const formatDate = (dateString: string): string => {
  try {
    if (/^\d{4}-\d{2}$/.test(dateString)) {
      const [year, month] = dateString.split('-');
      const date = new Date(parseInt(year), parseInt(month) - 1, 1);
      
      return new Intl.DateTimeFormat('en-US', { 
        year: 'numeric', 
        month: 'long'
      }).format(date);
    }
    return dateString; 
  } catch (error) {
    console.error('Error formatting date:', error);
    return dateString;
  }
};

const logMapStatus = (message: string, info?: any) => {
  const logStyle = 'background: #3498db; color: white; padding: 2px 5px; border-radius: 3px;';
  if (info) {
    console.log(`%c Map Status: ${message}`, logStyle, info);
  } else {
    console.log(`%c Map Status: ${message}`, logStyle);
  }
};

const calculateDistance = (coord1: [number, number], coord2: [number, number]): number => {
  const toRadian = (degree: number) => degree * Math.PI / 180;

  const R = 6371; 
  
  const lat1 = toRadian(coord1[0]);
  const lon1 = toRadian(coord1[1]);
  const lat2 = toRadian(coord2[0]);
  const lon2 = toRadian(coord2[1]);
  
  const dLat = lat2 - lat1;
  const dLon = lon2 - lon1;
  const a = Math.sin(dLat/2) * Math.sin(dLat/2) +
            Math.cos(lat1) * Math.cos(lat2) * 
            Math.sin(dLon/2) * Math.sin(dLon/2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
  const distance = R * c;
  
  return distance;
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
    
    const lng1 = p1[0];
    const lat1 = p1[1];
    const lng2 = p2[0];
    const lat2 = p2[1];
    
    const f = lat1 * lng2 - lng1 * lat2;
    area += f;
    cx += (lat1 + lat2) * f;
    cy += (lng1 + lng2) * f;
  }
  
  area *= 0.5;
  if (Math.abs(area) < 0.00001) {
    let sumLat = 0, sumLng = 0;
    points.forEach(p => {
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
  if (!feature || !feature.geometry || !feature.geometry.coordinates) {
    return [0, 0]; 
  }
  
  try {
    if (feature.geometry.type === 'MultiPolygon') {
      if (Array.isArray(feature.geometry.coordinates) && 
          Array.isArray(feature.geometry.coordinates[0]) && 
          Array.isArray(feature.geometry.coordinates[0][0])) {
        return getPolygonCentroid(feature.geometry.coordinates[0][0]);
      }
    } 
    else if (feature.geometry.type === 'Polygon') {
      if (Array.isArray(feature.geometry.coordinates) && 
          Array.isArray(feature.geometry.coordinates[0])) {
        return getPolygonCentroid(feature.geometry.coordinates[0]);
      }
    }
    else if (feature.geometry.type === 'Point') {
      if (Array.isArray(feature.geometry.coordinates) && 
          feature.geometry.coordinates.length >= 2) {
          
        return [feature.geometry.coordinates[1], feature.geometry.coordinates[0]];
      }
    }
  } catch (error) {
    console.error('Error calculating centroid:', error);
  }
  
  return [0, 0]; 
};

const MapView = () => {
  const mapRef = useRef<HTMLDivElement>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isLoadingResale, setIsLoadingResale] = useState(false);
  const [mapInfo, setMapInfo] = useState({ 
    zoom: 12, 
    center: [1.3271, 103.8198]
  });
  const [apiData, setApiData] = useState<ApiData | null>(null);
  const [resaleData, setResaleData] = useState<Record<string, ResaleDataItem[]>>({});
  const [apiError, setApiError] = useState<string | null>(null);
  const [debugInfo, setDebugInfo] = useState<string>('');
  const mapInstanceRef = useRef<any>(null);
  const geoJsonLayerRef = useRef<any>(null);
  const [mapInitialized, setMapInitialized] = useState(false);
  const [selectedBlock, setSelectedBlock] = useState<string | null>(null);
  const [dataLoadOptions, setDataLoadOptions] = useState({
    isFullDatasetMode: false,
    maxRecords: 10000,
  });
  const [mrtExitData, setMrtExitData] = useState<any>(null);
  const [loadingMrtExits, setLoadingMrtExits] = useState(false);
  const [showMrtExits, setShowMrtExits] = useState(false);
  const mrtExitsLayerRef = useRef<any>(null);

  const getBlockNumber = useCallback((properties: Record<string, any>): string | null => {
    if (properties.BLK_NO) {
      return properties.BLK_NO;
    }
    
    if (properties.Description) {
      const blkMatch = properties.Description.match(/BLK_NO<\/th>\s*<td>([^<]+)<\/td>/);
      if (blkMatch && blkMatch[1]) {
        return blkMatch[1].trim();
      }
    }
    
    return null;
  }, []);

  const validateDistances = useCallback((blockNumber: string, blockCoord: [number, number], mrtExits: any[]): void => {
    if (!mrtExits || mrtExits.length === 0 || !blockCoord) return;

    console.group(`Distance Validation for Block ${blockNumber}`);
    console.log('Block coordinates:', blockCoord[0].toFixed(6), blockCoord[1].toFixed(6));
    
    const nearbyExits = mrtExits
      .map(exit => {
        const exitCoord: [number, number] = [
          exit.geometry.coordinates[1],
          exit.geometry.coordinates[0]
        ];
        const distance = calculateDistance(blockCoord, exitCoord);
        return { 
          station: exit.properties.station_name,
          exit: exit.properties.exit_code,
          coordinates: [exitCoord[0].toFixed(6), exitCoord[1].toFixed(6)],
          distance: distance.toFixed(3)
        };
      })
      .filter(info => parseFloat(info.distance) <= 1.5)
      .sort((a, b) => parseFloat(a.distance) - parseFloat(b.distance));
    
    console.log('MRT exits within 1.5km:', nearbyExits);
    
    if (window.L && window.L.latLng && nearbyExits.length > 0) {
      const blockLatLng = window.L.latLng(blockCoord[0], blockCoord[1]);
      console.log('Cross-check with Leaflet distance function:');
      nearbyExits.slice(0, 3).forEach(exit => {
        const coords = exit.coordinates.map(parseFloat);
        const exitLatLng = window.L.latLng(coords[0], coords[1]);
        const leafletDist = (blockLatLng.distanceTo(exitLatLng) / 1000).toFixed(3);
        console.log(`${exit.station} ${exit.exit}: Haversine=${exit.distance}km, Leaflet=${leafletDist}km`);
      });
    }
    
    console.groupEnd();
  }, []);

  const addDebugButton = useCallback(() => {
    if (!mapInstanceRef.current || !mrtExitData || !apiData) return;
    
    const debugButton = document.createElement('button');
    debugButton.innerHTML = 'Reload MRT';
    debugButton.className = 'debug-mrt-button';
    debugButton.style.position = 'absolute';
    debugButton.style.bottom = '80px';
    debugButton.style.right = '20px';
    debugButton.style.zIndex = '1000';
    debugButton.style.padding = '8px 15px';
    debugButton.style.backgroundColor = '#e74c3c';
    debugButton.style.color = 'white';
    debugButton.style.border = 'none';
    debugButton.style.borderRadius = '4px';
    debugButton.style.cursor = 'pointer';
    
    debugButton.onclick = () => {
      const features = apiData.features || [];
      if (features.length === 0) return;
      
      const sampleSize = Math.min(5, features.length);
      const samples = [];
      for (let i = 0; i < sampleSize; i++) {
        const randomIndex = Math.floor(Math.random() * features.length);
        const feature = features[randomIndex];
        const blockNumber = getBlockNumber(feature.properties);
        if (blockNumber) {
          const blockCoord = getBlockCentroid(feature);
          samples.push({blockNumber, blockCoord});
        }
      }
      
      console.group('MRT Distance Debug');
      console.log(`Checking ${samples.length} random blocks`);
      samples.forEach(sample => {
        validateDistances(sample.blockNumber, sample.blockCoord, mrtExitData.features);
      });
      console.groupEnd();
    };
    
    document.body.appendChild(debugButton);
    
    return () => {
      if (debugButton.parentNode) {
        debugButton.parentNode.removeChild(debugButton);
      }
    };
  }, [apiData, mrtExitData, validateDistances, getBlockNumber]);

  const findNearbyMrtExits = useCallback((
    blockCoord: [number, number], 
    mrtExits: any[],
    maxDistance: number = 1
  ): { exits: any[], nearestExit: any | null } => {
    if (!mrtExits || mrtExits.length === 0 || !blockCoord) {
      return { exits: [], nearestExit: null };
    }

    let nearbyExits: any[] = [];
    let nearestExit = null;
    let minDistance = Infinity;

    if (isNaN(blockCoord[0]) || isNaN(blockCoord[1])) {
      console.error('Invalid block coordinates:', blockCoord);
      return { exits: [], nearestExit: null };
    }

    for (const exit of mrtExits) {
      try {
        if (!exit.geometry?.coordinates || 
            !Array.isArray(exit.geometry.coordinates) || 
            exit.geometry.coordinates.length < 2) {
          continue;
        }

        const exitCoord: [number, number] = [
          exit.geometry.coordinates[1],
          exit.geometry.coordinates[0]
        ];
        
        if (isNaN(exitCoord[0]) || isNaN(exitCoord[1])) {
          continue;
        }
        
        const distance = calculateDistance(blockCoord, exitCoord);
        
        if (distance <= maxDistance) {
          nearbyExits.push({
            ...exit,
            distance: distance
          });
        }
        
        if (distance < minDistance) {
          minDistance = distance;
          nearestExit = {
            ...exit,
            distance: distance
          };
        }
      } catch (err) {
        console.error('Error processing MRT exit:', err);
        continue;
      }
    }

    nearbyExits.sort((a, b) => a.distance - b.distance);
    
    return { 
      exits: nearbyExits,
      nearestExit: nearestExit 
    };
  }, []);

  const findNearestMrtExit = useCallback((
    blockCoord: [number, number], 
    mrtExits: any[]
  ): { exit: any; distance: number } | null => {
    if (!mrtExits || mrtExits.length === 0) {
      return null;
    }

    let nearestExit = null;
    let minDistance = Infinity;

    for (const exit of mrtExits) {
      const exitCoord: [number, number] = [
        exit.geometry.coordinates[1],
        exit.geometry.coordinates[0]
      ];
      
      const distance = calculateDistance(blockCoord, exitCoord);
      
      if (distance < minDistance) {
        minDistance = distance;
        nearestExit = {
          ...exit,
          distance: distance
        };
      }
    }

    return nearestExit ? { exit: nearestExit, distance: minDistance } : null;
  }, []);

  const toggleDataLoadMode = () => {
    setDataLoadOptions(prev => ({
      ...prev,
      isFullDatasetMode: !prev.isFullDatasetMode,
    }));
  };

  const LoadingProgress = () => {
    const progressMatch = debugInfo.match(/Loading data: (\d+)%/);
    const progress = progressMatch ? parseInt(progressMatch[1]) : 0;
    
    return (
      <div className="loading-progress">
        <div className="progress-bar-container">
          <div 
            className="progress-bar" 
            style={{ width: `${progress}%` }}
          ></div>
        </div>
        <div className="progress-text">{debugInfo}</div>
      </div>
    );
  };

  const filterAndProcessResaleData = (records: ResaleDataItem[]): Record<string, ResaleDataItem[]> => {
    const recentYearStart = 2020;
    const recentYearEnd = 2025;
  
    const allBlockData: Record<string, ResaleDataItem[]> = {};
    records.forEach(record => {
      if (!allBlockData[record.block]) {
        allBlockData[record.block] = [];
      }
      allBlockData[record.block].push(record);
    });
    
    const filteredData: Record<string, ResaleDataItem[]> = {};
    
    Object.entries(allBlockData).forEach(([block, transactions]) => {
      const sortedTransactions = [...transactions].sort(
        (a, b) => new Date(b.month).getTime() - new Date(a.month).getTime()
      );
      
      const getYear = (dateString: string): number => {
        return parseInt(dateString.split('-')[0]);
      };
      
      const recentTransactions = sortedTransactions.filter(
        t => {
          const year = getYear(t.month);
          return year >= recentYearStart && year <= recentYearEnd;
        }
      );
      
      if (recentTransactions.length > 0) {
        filteredData[block] = recentTransactions;
      } else if (sortedTransactions.length > 0) {
        filteredData[block] = [sortedTransactions[0]];
      }
    });
    
    return filteredData;
  };

  const fetchResaleData = useCallback(async () => {
    try {
      setIsLoadingResale(true);
      setDebugInfo('Fetching HDB resale data...');
      
      const datasetId = "d_8b84c4ee58e3cfc0ece0d773c8ca6abc";
      const recordsPerPage = 1000; 
      
      const maxPages = dataLoadOptions.isFullDatasetMode ? 50 : 10; 
      
      let currentPage = 0;
      let totalRecords = 0;
      let hasMoreData = true;
      
      const allRecords: ResaleDataItem[] = [];
      
      let totalExpectedRecords = 0;
      
      const initialUrl = `https://data.gov.sg/api/action/datastore_search?resource_id=${datasetId}&limit=1`;
      const initialResponse = await fetch(initialUrl);
      if (initialResponse.ok) {
        const initialData = await initialResponse.json() as ResaleDataResponse;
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
        
        if (currentPage > 0) {
          await new Promise(resolve => setTimeout(resolve, 200));
        }
        
        const url = `https://data.gov.sg/api/action/datastore_search?resource_id=${datasetId}&limit=${recordsPerPage}&offset=${offset}&sort=month desc`;
        
        const response = await fetch(url);
        if (!response.ok) {
          throw new Error(`API responded with status: ${response.status}`);
        }
        
        const data = await response.json() as ResaleDataResponse;
        
        if (!data.success) {
          throw new Error('Failed to fetch resale data');
        }
        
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
      
      const filteredBlockData = filterAndProcessResaleData(allRecords);
      
      const keptRecordsCount = Object.values(filteredBlockData)
        .reduce((sum, transactions) => sum + transactions.length, 0);
      
      setResaleData(filteredBlockData);
      
      setDebugInfo(
        `Loaded ${keptRecordsCount.toLocaleString()} filtered transactions ` +
        `(${Object.keys(filteredBlockData).length} blocks, focusing on 2020-2025)`
      );
      
      return filteredBlockData;
    } catch (error: any) {
      console.error('Error fetching resale data:', error);
      setApiError(`Resale data error: ${error.message || 'Unknown error'}`);
      setDebugInfo(`Resale data error: ${error.message}`);
      return {};
    } finally {
      setIsLoadingResale(false);
    }
  }, [dataLoadOptions.isFullDatasetMode]);
  
  const fetchApiData = async () => {
    try {
      setApiError(null);
      setDebugInfo('Fetching building data...');
      
      const datasetId = "d_16b157c52ed637edd6ba1232e026258d";
      const pollUrl = `https://api-open.data.gov.sg/v1/public/api/datasets/${datasetId}/poll-download`;
      
      const pollResponse = await fetch(pollUrl);
      if (!pollResponse.ok) {
        throw new Error(`API responded with status: ${pollResponse.status}`);
      }
      
      const pollJson = await pollResponse.json();
      
      if (pollJson.code !== 0) {
        throw new Error(pollJson.errMsg || 'Failed to fetch download URL');
      }
      
      const dataUrl = pollJson.data?.url;
      if (!dataUrl) {
        throw new Error('No data URL returned from API');
      }
      
      const dataResponse = await fetch(dataUrl);
      if (!dataResponse.ok) {
        throw new Error(`Data API responded with status: ${dataResponse.status}`);
      }
      
      const data = await dataResponse.json();
      setApiData(data);
      
      setDebugInfo(`Building data loaded with ${data.features?.length || 0} features`);
      
      return data;
    } catch (error: any) {
      console.error('Error fetching API data:', error);
      setApiError(error.message || 'Failed to fetch data from API');
      setDebugInfo(`Error: ${error.message}`);
      return null;
    }
  };

  const fetchMrtExitsData = async () => {
    try {
      setLoadingMrtExits(true);
      setDebugInfo('Fetching MRT exits data...');
      
      const datasetId = "d_b39d3a0871985372d7e1637193335da5";
      const pollUrl = `https://api-open.data.gov.sg/v1/public/api/datasets/${datasetId}/poll-download`;
      
      const pollResponse = await fetch(pollUrl);
      if (!pollResponse.ok) {
        throw new Error(`API responded with status: ${pollResponse.status}`);
      }
      
      const pollJson = await pollResponse.json() as MrtExitDataResponse;
      
      if (pollJson.code !== 0) {
        throw new Error(pollJson.errMsg || 'Failed to fetch MRT exits download URL');
      }
      
      const dataUrl = pollJson.data?.url;
      if (!dataUrl) {
        throw new Error('No MRT exits data URL returned from API');
      }
      
      const dataResponse = await fetch(dataUrl);
      if (!dataResponse.ok) {
        throw new Error(`MRT exits data API responded with status: ${dataResponse.status}`);
      }
      
      const data = await dataResponse.json();
      
      if (data && data.features && Array.isArray(data.features)) {
        data.features = data.features.map((feature: MrtExitFeature) => {
          const stationMatch = feature.properties.Description.match(/STATION_NA<\/th>\s*<td>([^<]+)<\/td>/i);
          const exitMatch = feature.properties.Description.match(/EXIT_CODE<\/th>\s*<td>([^<]+)<\/td>/i);
          
          return {
            ...feature,
            properties: {
              ...feature.properties,
              station_name: stationMatch ? stationMatch[1] : undefined,
              exit_code: exitMatch ? exitMatch[1] : undefined
            }
          };
        });
      }
      
      setMrtExitData(data);
      setDebugInfo(`MRT exits data loaded with ${data.features?.length || 0} features`);
      
      return data;
    } catch (error: any) {
      console.error('Error fetching MRT exits data:', error);
      setApiError(`MRT exits data error: ${error.message || 'Unknown error'}`);
      setDebugInfo(`MRT exits error: ${error.message}`);
      return null;
    } finally {
      setLoadingMrtExits(false);
    }
  };

  const createPopupContent = useCallback((feature: any, blockResaleData: ResaleDataItem[] | undefined): string => {
    const blockNumber = getBlockNumber(feature.properties);
    
    let popupContent = '<div class="custom-popup">';
    
    popupContent += `<h3>Block ${blockNumber || 'Unknown'}</h3>`;
    
    if (blockNumber) {
      popupContent += `<p>Street: ${feature.properties.ST_COD || 'N/A'}</p>`;
      
      if (mrtExitData && feature.geometry.coordinates) {
        const blockCoord = getBlockCentroid(feature);
        
        const { exits: nearbyExits, nearestExit } = findNearbyMrtExits(blockCoord, mrtExitData.features, 1);
        
        if (nearbyExits.length > 0) {
          const nearestExitData = nearbyExits[0];
          const distanceStr = nearestExitData.distance.toFixed(2);
          
          let mrtInfo = `<div class="mrt-info nearby-mrt">`;
          mrtInfo += `<h4>MRT Access: ${nearbyExits.length} exits within 1km 🚶</h4>`;
          
          if (nearbyExits.length === 1) {
            const exit = nearbyExits[0];
            const stationName = exit.properties.station_name || 'Unknown Station';
            const exitCode = exit.properties.exit_code || '';
            
            mrtInfo += `<p>${stationName} ${exitCode} (${exit.distance.toFixed(2)} km)</p>`;
          } else {
            mrtInfo += `<p>Nearest: ${nearestExitData.properties.station_name} ${nearestExitData.properties.exit_code || ''} (${distanceStr} km)</p>`;
            
            const stations = new Set<string>();
            nearbyExits.forEach((exit: any) => {
              if (exit.properties.station_name) {
                stations.add(exit.properties.station_name);
              }
            });
            
            mrtInfo += `<p>Stations: ${Array.from(stations).slice(0, 3).join(', ')}${stations.size > 3 ? '...' : ''}</p>`;
          }
          
          if (nearbyExits.length > 1) {
            mrtInfo += `<div class="mrt-exits-list-toggle" data-block="${blockNumber}">View all ${nearbyExits.length} exits</div>`;
          }
          
          mrtInfo += `</div>`;
          
          popupContent += mrtInfo;
        } else if (nearestExit) {
          const distanceStr = nearestExit.distance.toFixed(2);
          const stationName = nearestExit.properties.station_name || 'Unknown Station';
          const exitCode = nearestExit.properties.exit_code || '';
          
          let mrtInfo = `<div class="mrt-info">`;
          mrtInfo += `<h4>Nearest MRT: 🚆</h4>`;
          mrtInfo += `<p>${stationName} ${exitCode}</p>`;
          mrtInfo += `<p>Distance: <strong>${distanceStr} km</strong></p>`;
          mrtInfo += `</div>`;
          
          popupContent += mrtInfo;
        }
      }
    }
    
    if (blockResaleData && blockResaleData.length > 0) {
      let totalPrice = 0;
      blockResaleData.forEach(item => {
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
      
      popupContent += `<button class="view-details-btn" onclick="window.showBlockDetail('${blockNumber}')">View All Details</button>`;
    } else {
      popupContent += '<p>No resale data available for this block</p>';
    }
    
    popupContent += '</div>';
    return popupContent;
  }, [mrtExitData, findNearbyMrtExits, getBlockNumber]);

  const getBlockStyle = useCallback((feature: any, blockToResaleData: Record<string, ResaleDataItem[]>) => {
    const baseStyle = {
      color: '#3388ff',
      weight: 1,
      opacity: 0.5,
      fillColor: '#cccccc',
      fillOpacity: 0.2
    };
    
    const blockNumber = getBlockNumber(feature.properties);
    if (!blockNumber || !blockToResaleData[blockNumber]) {
      return baseStyle;
    }
  
    let isNearMrt = false;
    let numNearbyMrt = 0;
    if (mrtExitData && feature.geometry.coordinates) {
      const blockCoord = getBlockCentroid(feature);
      
      const { exits: nearbyExits } = findNearbyMrtExits(blockCoord, mrtExitData.features, 1);
      numNearbyMrt = nearbyExits.length;
      isNearMrt = numNearbyMrt > 0;
    }
    
    const hasRecentData = blockToResaleData[blockNumber].some(item => {
      const year = parseInt(item.month.split('-')[0]);
      return year >= 2020 && year <= 2025;
    });
    
    if (hasRecentData) {
      let fillOpacity = 0.4;
      let color = '#33a02c';  
      
      if (isNearMrt) {
        if (numNearbyMrt >= 5) {
          color = '#006d2c';
          fillOpacity = 0.6;
        } else if (numNearbyMrt >= 2) {
          color = '#2ca25f';
          fillOpacity = 0.5;
        } else {
          color = '#66c2a4';
          fillOpacity = 0.45;
        }
      }
      
      return {
        color: color,
        weight: 1,
        opacity: 0.8,
        fillColor: color,
        fillOpacity: fillOpacity
      };
    } else {
      let fillOpacity = 0.3;
      let color = '#ff7f00';  
  
      if (isNearMrt) {
        if (numNearbyMrt >= 5) {
          color = '#b30000';
          fillOpacity = 0.5;
        } else if (numNearbyMrt >= 2) {
          color = '#e31a1c';
          fillOpacity = 0.45;
        } else {
          color = '#fc4e2a';
          fillOpacity = 0.4;
        }
      }
      
      return {
        color: color,
        weight: 1,
        opacity: 0.7,
        fillColor: color,
        fillOpacity: fillOpacity
      };
    }
  }, [getBlockNumber, mrtExitData, findNearbyMrtExits]);

  const addGeoJsonToMap = (map: any, data: any, blockToResaleData: Record<string, ResaleDataItem[]>) => {
    try {
      if (!map || !window.L) {
        setDebugInfo('Map or Leaflet not initialized');
        return null;
      }

      if (geoJsonLayerRef.current) {
        geoJsonLayerRef.current.remove();
        geoJsonLayerRef.current = null;
      }

      if (!data || !data.features) {
        setDebugInfo('No valid GeoJSON data to display');
        return null;
      }
      window.showBlockDetail = (blockNumber: string) => {
        setSelectedBlock(blockNumber);
      };

      const geoJsonOptions = {
        style: function(feature: any) {
          return getBlockStyle(feature, blockToResaleData);
        },
        onEachFeature: function(feature: any, layer: any) {
          if (feature.properties) {
            const blockNumber = getBlockNumber(feature.properties);
            const blockResaleData = blockNumber ? blockToResaleData[blockNumber] : undefined;
            
            const popupContent = createPopupContent(feature, blockResaleData);
            layer.bindPopup(popupContent);
            
            layer.on('click', () => {
              if (blockNumber) {
                setSelectedBlock(blockNumber);
              }
            });
          }
        }
      };
      
      try {
        const geoJsonLayer = window.L.geoJSON(data, geoJsonOptions);
        geoJsonLayerRef.current = geoJsonLayer;
        geoJsonLayer.addTo(map);
        map.fitBounds([[1.15, 103.6], [1.5, 104.1]]);
        
        setDebugInfo(`Successfully added ${data.features.length} GeoJSON features to map`);
        return geoJsonLayer;
      } catch (geoJsonError: any) {
        console.error('Error creating GeoJSON layer:', geoJsonError);
        setDebugInfo(`Error creating GeoJSON layer: ${geoJsonError instanceof Error ? geoJsonError.message : String(geoJsonError)}`);
        return null;
      }
    } catch (error: any) {
      console.error('Error adding GeoJSON to map:', error);
      setDebugInfo(`Error adding GeoJSON: ${error instanceof Error ? error.message : String(error)}`);
      return null;
    }
  };

  const displayMrtExits = useCallback(() => {
    if (!mapInstanceRef.current || !mrtExitData || !window.L) {
      return;
    }
  
    try {
      if (mrtExitsLayerRef.current) {
        mrtExitsLayerRef.current.remove();
        mrtExitsLayerRef.current = null;
      }
  
      setDebugInfo('Displaying MRT exits on map...');
  
      const mrtExitsLayer = window.L.geoJSON(mrtExitData, {
        pointToLayer: function(feature: any, latlng: any) {
          return window.L.circleMarker(latlng, {
            radius: 4,
            fillColor: '#e74c3c',
            color: '#c0392b',
            weight: 1,
            opacity: 0.8,
            fillOpacity: 0.6,
            className: 'mrt-exit-marker'
          });
        },
        onEachFeature: function(feature: any, layer: any) {
          const stationName = feature.properties.station_name || 'Unknown Station';
          const exitCode = feature.properties.exit_code || 'Unknown Exit';
          
          const popupContent = `
            <div class="mrt-exit-popup">
              <h3>${stationName}</h3>
              <p><strong>Exit:</strong> ${exitCode}</p>
            </div>
          `;
          
          layer.bindPopup(popupContent);
        }
      });
  
      mrtExitsLayerRef.current = mrtExitsLayer;
      mrtExitsLayer.addTo(mapInstanceRef.current);
      
      setDebugInfo(`Successfully displayed ${mrtExitData.features?.length || 0} MRT exits on map`);
    } catch (error: any) {
      console.error('Error displaying MRT exits:', error);
      setDebugInfo(`Error displaying MRT exits: ${error.message}`);
    }
  }, [mrtExitData]);

  const loadLeafletScript = () => {
    return new Promise<void>((resolve, reject) => {
      logMapStatus('Checking for Leaflet');
      
      const existingScripts = document.querySelectorAll('script[src*="leaflet"]');
      existingScripts.forEach(script => script.remove());
      
      if (window.L && typeof window.L.map === 'function') {
        logMapStatus('Leaflet already loaded');
        resolve();
        return;
      }
      
      logMapStatus('Loading Leaflet script');
      const script = document.createElement('script');
      script.src = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';
      script.integrity = 'sha256-20nQCchB9co0qIjJZRGuk2/Z9VM+kNiyxNV1lvTlZBo=';
      script.crossOrigin = '';
      
      script.onload = () => {
        logMapStatus('Leaflet script loaded successfully');
        resolve();
      };
      
      script.onerror = (error) => {
        console.error('Failed to load Leaflet:', error);
        
        const fallbackScript = document.createElement('script');
        fallbackScript.src = 'https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.js';
        fallbackScript.onload = () => {
          logMapStatus('Leaflet loaded from fallback CDN');
          resolve();
        };
        fallbackScript.onerror = () => reject(new Error('Failed to load Leaflet from both CDNs'));
        document.head.appendChild(fallbackScript);
      };
      
      document.head.appendChild(script);
      
      const existingLinks = document.querySelectorAll('link[href*="leaflet.css"]');
      existingLinks.forEach(link => link.remove());
      
      const link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';
      link.integrity = 'sha256-p4NxAoJBhIIN+hmNHrzRCf9tD/miZyoHS5obTRR9BMY=';
      link.crossOrigin = '';
      document.head.appendChild(link);
    });
  };

  const initializeMap = async () => {
    try {
      if (!mapRef.current) {
        logMapStatus('Error: Map container ref not available');
        return null;
      }
      
      const containerWidth = mapRef.current.offsetWidth;
      const containerHeight = mapRef.current.offsetHeight;
      
      logMapStatus('Map container dimensions', { width: containerWidth, height: containerHeight });
      
      if (containerWidth === 0 || containerHeight === 0) {
        logMapStatus('Warning: Map container has zero dimensions');
        mapRef.current.style.width = '100%';
        mapRef.current.style.height = '500px';
      }
      
      if (typeof window.L !== 'object' || typeof window.L.map !== 'function') {
        logMapStatus('Error: Leaflet not properly loaded');
        return null;
      }

      if (mapInstanceRef.current) {
        logMapStatus('Cleaning up existing map instance');
        mapInstanceRef.current.remove();
        mapInstanceRef.current = null;
      }

      logMapStatus('Creating new map instance');
      const map = window.L.map(mapRef.current, {
        center: window.L.latLng(mapInfo.center[0], mapInfo.center[1]),
        zoom: mapInfo.zoom,
        minZoom: 11,
        maxZoom: 18,
        attributionControl: false,
        zoomControl: false
      });

      mapInstanceRef.current = map;
      await new Promise(resolve => setTimeout(resolve, 100));

      logMapStatus('Adding tile layer');
      try {
        window.L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
          attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
        }).addTo(map);
      } catch (tileError) {
        logMapStatus('Error adding OpenStreetMap tiles, trying OneMap');
        window.L.tileLayer('https://www.onemap.gov.sg/maps/tiles/Default/{z}/{x}/{y}.png', {
          attribution: '<img src="https://www.onemap.gov.sg/web-assets/images/logo/om_logo.png" style="height:20px;width:20px;"/>&nbsp;<a href="https://www.onemap.gov.sg/">OneMap</a>'
        }).addTo(map);
      }

      window.L.control.attribution({ position: 'bottomright' }).addTo(map);
      window.L.control.zoom({ position: 'topright' }).addTo(map);
      window.L.control.scale({ position: 'bottomright', metric: true }).addTo(map);

      map.on('zoomend moveend', () => {
        setMapInfo({
          zoom: map.getZoom(),
          center: [map.getCenter().lat, map.getCenter().lng]
        });
      });

      // window.L.marker([1.3521, 103.8198])
      //   .addTo(map)
      //   .bindPopup('Singapore')
      //   .openPopup();

      setMapInitialized(true);
      setIsLoading(false);
      logMapStatus('Map initialized successfully');
      
      return map;
    } catch (error: any) {
      console.error('Error initializing map:', error);
      setDebugInfo(`Map initialization error: ${error instanceof Error ? error.message : String(error)}`);
      setIsLoading(false);
      return null;
    }
  };

  const loadAllData = useCallback(async (map: any) => {
    try {
      setDebugInfo('Loading map and resale data...');
      
      const buildingData = await fetchApiData();
      
      const resaleDataMap = await fetchResaleData();
      
      if (map && buildingData) {
        addGeoJsonToMap(map, buildingData, resaleDataMap);
      }
    } catch (error: any) {
      console.error('Error loading data:', error);
      setDebugInfo(`Data loading error: ${error.message}`);
    }
  }, [fetchApiData, fetchResaleData]);

  useEffect(() => {
    let isMounted = true;
    
    const initApp = async () => {
      try {
        logMapStatus('Starting map initialization');
        setIsLoading(true);
        setDebugInfo('Loading map...');
        
        await loadLeafletScript();
        
        if (!isMounted) return;
        
        await new Promise(resolve => setTimeout(resolve, 500));
        
        if (!isMounted) return;
        
        const map = await initializeMap();
        
        if (!isMounted) return;
        
        if (map) {
          logMapStatus('Map created, loading data');
          setDebugInfo('Map loaded, fetching data...');
          await loadAllData(map);
        } else {
          setDebugInfo('Failed to initialize map');
        }
      } catch (error: any) {
        console.error('App initialization error:', error);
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
          mapInstanceRef.current.remove();
          window.showBlockDetail = undefined;
        } catch (error) {
          console.error('Error cleaning up map:', error);
        }
      }
    };
  }, []);

  useEffect(() => {
    if (showMrtExits && !mrtExitData && mapInitialized) {
      fetchMrtExitsData().then(data => {
        if (data) displayMrtExits();
      });
    } else if (showMrtExits && mrtExitData) {
      displayMrtExits();
    } else if (!showMrtExits && mrtExitsLayerRef.current) {
      mrtExitsLayerRef.current.remove();
      mrtExitsLayerRef.current = null;
    }
  }, [showMrtExits, mrtExitData, mapInitialized, displayMrtExits]);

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
    
    let nearbyMrtExits: any[] = [];
    if (apiData && mrtExitData) {
      const blockFeature = apiData.features?.find(f => 
        getBlockNumber(f.properties) === selectedBlock
      );
      
      if (blockFeature && blockFeature.geometry.coordinates) {
        const blockCoord = getBlockCentroid(blockFeature);
        
        const result = findNearbyMrtExits(blockCoord, mrtExitData.features, 1);
        nearbyMrtExits = result.exits;
      }
    }
    const stationGroups: {[key: string]: any[]} = {};
    nearbyMrtExits.forEach(exit => {
      const stationName = exit.properties.station_name || 'Unknown Station';
      if (!stationGroups[stationName]) {
        stationGroups[stationName] = [];
      }
      stationGroups[stationName].push(exit);
    });
    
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
            
            {nearbyMrtExits.length > 0 && (
              <div className="stat-item mrt-stat">
                <div className="stat-value">
                  {nearbyMrtExits.length}
                </div>
                <div className="stat-label">
                  MRT Exit{nearbyMrtExits.length === 1 ? '' : 's'} within 1km
                </div>
              </div>
            )}
          </div>
          
          {nearbyMrtExits.length > 0 && (
            <div className="nearby-mrt-exits">
              <h4>Nearby MRT Stations</h4>
              <div className="mrt-stations-list">
                {Object.entries(stationGroups).map(([stationName, exits]) => (
                  <div key={stationName} className="mrt-station-item">
                    <div className="station-name">{stationName}</div>
                    <div className="station-exits">
                      {exits.map((exit, index) => (
                        <div key={index} className="exit-item">
                          <span className="exit-code">{exit.properties.exit_code || 'Exit'}</span>
                          <span className="exit-distance">{exit.distance.toFixed(2)} km</span>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
          
          <div className="transaction-list">
            <table>
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Flat Type</th>
                  <th>Storey</th>
                  <th>Area (sqm)</th>
                  <th>Price (SGD)</th>
                </tr>
              </thead>
              <tbody>
                {[...blockTransactions]
                  .sort((a, b) => new Date(b.month).getTime() - new Date(a.month).getTime())
                  .map((transaction, idx) => (
                    <tr key={idx}>
                      <td>{formatDate(transaction.month)}</td>
                      <td>{transaction.flat_type}</td>
                      <td>{transaction.storey_range}</td>
                      <td>{transaction.floor_area_sqm}</td>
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

  const refreshData = async () => {
    try {
      setDebugInfo('Refreshing data...');
      if (mapInstanceRef.current && mapInitialized) {
        await loadAllData(mapInstanceRef.current);
      } else {
        setDebugInfo('Map not initialized, cannot refresh data');
      }
    } catch (error: any) {
      console.error('Error refreshing data:', error);
      setDebugInfo(`Refresh error: ${error.message}`);
    }
  };

  const toggleMrtExits = () => {
    setShowMrtExits(prev => !prev);
  };

  useEffect(() => {
    let removeDebugButton: (() => void) | undefined;
    
    if (process.env.NODE_ENV === 'development' && mapInitialized && mrtExitData && apiData) {
      removeDebugButton = addDebugButton();
    }
    
    return () => {
      if (removeDebugButton) removeDebugButton();
    };
  }, [mapInitialized, mrtExitData, apiData, addDebugButton]);

  return (
    <div className="map-page-container">
      <Navigation />
      <div className="map-container">
        <h1>HDB Resale Map</h1>
        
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
            {dataLoadOptions.isFullDatasetMode 
              ? "Full Dataset Mode (All Records)"
              : "Fast Mode (Limited Records)"}
          </span>
          <label className="toggle-switch mrt-exits-toggle">
            <input 
              type="checkbox" 
              checked={showMrtExits}
              onChange={toggleMrtExits}
              disabled={isLoading}
            />
            <span className="toggle-slider"></span>
          </label>
          <span className="toggle-label">
            {showMrtExits ? "Hide MRT" : "Show MRT"}
          </span>
        </div>
        
        {(isLoadingResale || loadingMrtExits) && <LoadingProgress />}
        
        <div 
          ref={mapRef} 
          className="map-view"
          id="mapContainer"
          style={{ 
            height: '500px', 
            width: '100%',
            border: '1px solid #ddd',
            borderRadius: '8px',
            visibility: isLoading ? 'hidden' : 'visible'
          }}
        ></div>
        <div className="map-info">
          {!isLoading && (
            <>
              <p>Zoom Level: {mapInfo.zoom}</p>
              <p>Center: {mapInfo.center[0].toFixed(4)}, {mapInfo.center[1].toFixed(4)}</p>
            </>
          )}
          {apiData && apiData.features && (
            <p>Buildings: {apiData.features.length} available</p>
          )}
          {Object.keys(resaleData).length > 0 && (
            <p>Resale Data: {Object.keys(resaleData).length} blocks with {
              Object.values(resaleData).reduce((acc, blockData) => acc + blockData.length, 0)
            } transactions</p>
          )}
          {showMrtExits && mrtExitData && (
            <p>MRT Exits: {mrtExitData.features?.length || 0} displayed</p>
          )}
        </div>
        
        {renderBlockDetails()}
        
        <div className="map-controls">
        </div>
      </div>
    </div>
  );
};

export default MapView;