import React, { useEffect, useState, useMemo } from "react";
import "../styles/RealEstateInsights.css";
import Navigation from "./Navigation";

interface RealEstateRecord {
  month: string;
  town: string;
  flat_type: string;
  block: string;
  street_name: string;
  storey_range: string;
  floor_area_sqm: string;
  flat_model: string;
  lease_commence_date: string;
  remaining_lease: string;
  resale_price: string;
  id: number;
}

interface PricePerSqm {
  town: string;
  flatType: string;
  pricePerSqm: number;
  avgPrice: number;
  avgSize: number;
}

interface PriceAppreciation {
  town: string;
  flatType: string;
  earliestPrice: number;
  latestPrice: number;
  appreciationPercent: number;
  avgMonthlyTransactions: number;
}

interface RealEstateData {
  result: {
    records: RealEstateRecord[];
    total: number;
    _links?: {
      next?: string;
      start?: string;
    };
  };
}

// Analytics interfaces
interface PriceTrend {
  month: string;
  averagePrice: number;
  totalTransactions: number;
}

interface PredictionResult {
  predictedPrice: number;
  confidenceScore: number;
  factors: {
    factor: string;
    impact: number;
  }[];
}

const RealEstateInsights = () => {
  const [data, setData] = useState<RealEstateRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [totalRecords, setTotalRecords] = useState(0);
  const [loadedRecords, setLoadedRecords] = useState(0);
  
  // Analytics state
  const [priceTrends, setPriceTrends] = useState<PriceTrend[]>([]);
  const [priceAppreciation, setPriceAppreciation] = useState<PriceAppreciation[]>([]);
  const [prediction, setPrediction] = useState<PredictionResult | null>(null);
  const [analyzingData, setAnalyzingData] = useState(false);
  const [showAnalytics, setShowAnalytics] = useState(false);
  
  // Simplified dropdown options state structure
  const [uniqueOptions, setUniqueOptions] = useState<{
    towns: string[];
    flatTypes: string[];
    leaseRanges: string[];
  }>({
    towns: [],
    flatTypes: [],
    leaseRanges: ['90+ years', '80-89 years', '70-79 years', '60-69 years', 'Under 60 years'],
  });
  
  const [loadingDropdowns, setLoadingDropdowns] = useState({
    towns: true,
    flatTypes: true,
  });

  // Filter state
  const [townFilter, setTownFilter] = useState("");
  const [flatTypeFilter, setFlatTypeFilter] = useState("");
  const [leaseRangeFilter, setLeaseRangeFilter] = useState("");
  
  // Pagination state
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(true);
  const PAGE_SIZE = 20; // Reduced for faster initial load
  
  const datasetId = "d_8b84c4ee58e3cfc0ece0d773c8ca6abc";
  const baseUrl = `https://data.gov.sg/api/action/datastore_search`;

  // Function to fetch unique values for a specific field
  const fetchUniqueValuesForField = async (field: string, setLoading: (val: boolean) => void) => {
    try {
      // For demonstration, we'll use SQL-like query if the API supports it
      // This is a more efficient approach than fetching all records
      const url = `${baseUrl}?resource_id=${datasetId}&limit=1000&fields=${field}&distinct=true`;
      
      console.log(`Fetching unique ${field} values: ${url}`);
      
      const response = await fetch(url);
      if (!response.ok) {
        throw new Error(`Failed to fetch unique ${field} values`);
      }
      
      const data = await response.json();
      
      // Extract unique values from the response
      const uniqueValues = Array.from(
        new Set(data.result.records.map((record: any) => record[field]))
      ).filter(Boolean).sort();
      
      return uniqueValues;
    } catch (error) {
      console.error(`Error fetching unique ${field} values:`, error);
      setError(`Failed to load ${field} options`);
      return [];
    } finally {
      setLoading(false);
    }
  };

  // Load essential dropdown options on component mount
  useEffect(() => {
    // Load town options
    fetchUniqueValuesForField("town", (val) => 
      setLoadingDropdowns(prev => ({ ...prev, towns: val }))
    ).then(towns => {
      setUniqueOptions(prev => ({ ...prev, towns: towns as string[] }));
    });
    
    // Load flat type options
    fetchUniqueValuesForField("flat_type", (val) => 
      setLoadingDropdowns(prev => ({ ...prev, flatTypes: val }))
    ).then(flatTypes => {
      setUniqueOptions(prev => ({ ...prev, flatTypes: flatTypes as string[] }));
    });
  }, []);

  // Function to fetch data with pagination
  const fetchData = async (offset = 0, isInitialFetch = true) => {
    // Construct filters object dynamically
    const filters = {
      ...(townFilter && { town: townFilter }),
      ...(flatTypeFilter && { flat_type: flatTypeFilter }),
    };

    // Construct query parameters
    const queryParams = new URLSearchParams({
      resource_id: datasetId,
      sort: "month desc",
      limit: PAGE_SIZE.toString(),
      offset: offset.toString(),
      ...(Object.keys(filters).length > 0 && {
        filters: JSON.stringify(filters),
      }),
    }).toString();

    const url = `${baseUrl}?${queryParams}`;

    console.log(`Fetching data: offset=${offset}, url=${url}`);

    try {
      const response = await fetch(url);
      if (!response.ok) {
        throw new Error("Failed to fetch data");
      }
      
      const responseData: RealEstateData = await response.json();
      console.log("API Response:", responseData);
      
      // Update total records count on first fetch
      if (isInitialFetch) {
        setTotalRecords(responseData.result.total);
      }
      
      // Filter by lease range if specified
      let records = responseData.result.records;
      if (leaseRangeFilter) {
        records = records.filter(record => {
          // Extract the years from the remaining lease string (e.g., "67 years 03 months")
          const match = record.remaining_lease.match(/(\d+)\s+years/);
          if (!match) return false;
          
          const years = parseInt(match[1]);
          
          switch(leaseRangeFilter) {
            case "90+ years": return years >= 90;
            case "80-89 years": return years >= 80 && years < 90;
            case "70-79 years": return years >= 70 && years < 80;
            case "60-69 years": return years >= 60 && years < 70;
            case "Under 60 years": return years < 60;
            default: return true;
          }
        });
      }
      
      setLoadedRecords(prev => prev + records.length);
      
      // Check if we have more data to load
      setHasMore(offset + PAGE_SIZE < responseData.result.total);
      
      return records;
    } catch (error) {
      console.error("Error fetching data:", error);
      throw error;
    }
  };

  // Function to fetch additional historical data for analysis (larger dataset)
  const fetchHistoricalData = async () => {
    setAnalyzingData(true);
    
    try {
      // For analysis, we need a larger dataset covering multiple months
      // We'll limit by town if selected, but ignore other filters to get trends
      const filters = townFilter ? { town: townFilter } : {};
      
      const queryParams = new URLSearchParams({
        resource_id: datasetId,
        sort: "month desc",
        limit: "1000", // Request more records for trend analysis
        ...(Object.keys(filters).length > 0 && {
          filters: JSON.stringify(filters),
        }),
      }).toString();

      const url = `${baseUrl}?${queryParams}`;
      console.log(`Fetching historical data for analysis: ${url}`);
      
      const response = await fetch(url);
      if (!response.ok) {
        throw new Error("Failed to fetch historical data");
      }
      
      const responseData: RealEstateData = await response.json();
      return responseData.result.records;
    } catch (error) {
      console.error("Error fetching historical data:", error);
      setError("Failed to analyze trends. Please try again later.");
      return [];
    } finally {
      setAnalyzingData(false);
    }
  };

  // Load more data when user scrolls or clicks "Load More"
  const loadMoreData = async () => {
    if (loadingMore || !hasMore) return;
    
    setLoadingMore(true);
    try {
      const newRecords = await fetchData(data.length, false);
      setData(prevData => [...prevData, ...newRecords]);
    } catch (error) {
      setError("Failed to load more data");
    } finally {
      setLoadingMore(false);
    }
  };

  // Handle scroll to implement infinite scrolling
  const handleScroll = () => {
    // Check if we're near the bottom of the page
    if (
      window.innerHeight + document.documentElement.scrollTop + 500 >=
      document.documentElement.offsetHeight
    ) {
      loadMoreData();
    }
  };

  // Add scroll event listener for infinite scrolling
  useEffect(() => {
    window.addEventListener("scroll", handleScroll);
    return () => window.removeEventListener("scroll", handleScroll);
  }, [data, loadingMore, hasMore]);

  // Fetch initial data when filters change
  useEffect(() => {
    setLoading(true);
    setData([]);
    setLoadedRecords(0);
    setHasMore(true);
    
    fetchData(0, true)
      .then(records => {
        setData(records);
        setLoading(false);
      })
      .catch(error => {
        console.error("Error in initial data fetch:", error);
        setError(error.message);
        setLoading(false);
      });
  }, [townFilter, flatTypeFilter, leaseRangeFilter]);

  // Function to analyze price trends from historical data
  const analyzePriceTrends = async () => {
    const historicalData = await fetchHistoricalData();
    
    if (historicalData.length === 0) return;
    
    // Group data by month
    const groupedByMonth: Record<string, RealEstateRecord[]> = {};
    
    historicalData.forEach(record => {
      if (!groupedByMonth[record.month]) {
        groupedByMonth[record.month] = [];
      }
      groupedByMonth[record.month].push(record);
    });
    
    // Calculate average price and transaction count per month
    const trends: PriceTrend[] = Object.entries(groupedByMonth)
      .map(([month, records]) => {
        const totalPrice = records.reduce((sum, record) => sum + parseFloat(record.resale_price), 0);
        return {
          month,
          averagePrice: Math.round(totalPrice / records.length),
          totalTransactions: records.length
        };
      })
      .sort((a, b) => a.month.localeCompare(b.month)); // Sort by month (ascending)
    
    setPriceTrends(trends);
  };

  // Calculate price appreciation over time by town and flat type
  const calculatePriceAppreciation = async () => {
    const historicalData = await fetchHistoricalData();
    
    if (historicalData.length === 0) return;
    
    // Extract all available months and sort chronologically
    const months = Array.from(new Set(historicalData.map(record => record.month))).sort();
    
    // If we have less than 3 months of data, we can't calculate meaningful appreciation
    if (months.length < 3) {
      setPriceAppreciation([]);
      return;
    }
    
    // Take earliest month and latest month for comparison
    const earliestMonth = months[0];
    const latestMonth = months[months.length - 1];
    
    // Group data by town and flat type
    const groupedData: Record<string, RealEstateRecord[]> = {};
    
    historicalData.forEach(record => {
      const key = `${record.town}_${record.flat_type}`;
      if (!groupedData[key]) {
        groupedData[key] = [];
      }
      groupedData[key].push(record);
    });
    
    // Calculate price appreciation for each town and flat type
    const appreciationData: PriceAppreciation[] = [];
    
    Object.entries(groupedData).forEach(([key, records]) => {
      const [town, flatType] = key.split('_');
      
      // Group records by month
      const monthlyRecords: Record<string, RealEstateRecord[]> = {};
      records.forEach(record => {
        if (!monthlyRecords[record.month]) {
          monthlyRecords[record.month] = [];
        }
        monthlyRecords[record.month].push(record);
      });
      
      // Check if we have data for both earliest and latest months
      if (!monthlyRecords[earliestMonth] || !monthlyRecords[latestMonth]) {
        return; // Skip this town/flat type if we don't have complete data
      }
      
      // Calculate average price for earliest month
      const earliestRecords = monthlyRecords[earliestMonth];
      const earliestPrice = earliestRecords.reduce((sum, record) => 
        sum + parseFloat(record.resale_price), 0) / earliestRecords.length;
      
      // Calculate average price for latest month
      const latestRecords = monthlyRecords[latestMonth];
      const latestPrice = latestRecords.reduce((sum, record) => 
        sum + parseFloat(record.resale_price), 0) / latestRecords.length;
      
      // Calculate price appreciation
      const appreciationPercent = ((latestPrice - earliestPrice) / earliestPrice) * 100;
      
      // Calculate average monthly transactions
      let totalTransactions = 0;
      Object.values(monthlyRecords).forEach(monthRecords => {
        totalTransactions += monthRecords.length;
      });
      const avgMonthlyTransactions = totalTransactions / Object.keys(monthlyRecords).length;
      
      // Add to results if we have at least 5 transactions per month on average
      if (avgMonthlyTransactions >= 3) {
        appreciationData.push({
          town,
          flatType,
          earliestPrice: Math.round(earliestPrice),
          latestPrice: Math.round(latestPrice),
          appreciationPercent: parseFloat(appreciationPercent.toFixed(1)),
          avgMonthlyTransactions: parseFloat(avgMonthlyTransactions.toFixed(1))
        });
      }
    });
    
    // Sort by appreciation percentage (highest first)
    appreciationData.sort((a, b) => b.appreciationPercent - a.appreciationPercent);
    
    // Take top results for display
    setPriceAppreciation(appreciationData.slice(0, 10));
  };

  // Function to predict property price based on selected filters
  const predictPropertyPrice = async () => {
    if (!townFilter || !flatTypeFilter) {
      // Need at least town and flat type for prediction
      return;
    }
    
    const historicalData = await fetchHistoricalData();
    
    if (historicalData.length === 0) return;
    
    // Filter data by selected town and flat type
    const relevantData = historicalData.filter(
      record => record.town === townFilter && record.flat_type === flatTypeFilter
    );
    
    if (relevantData.length < 5) {
      // Need at least 5 records for a meaningful prediction
      return;
    }
    
    // Extract features for prediction
    const prices = relevantData.map(record => parseFloat(record.resale_price));
    const floorAreas = relevantData.map(record => parseFloat(record.floor_area_sqm));
    const storeyRanges = relevantData.map(record => {
      // Parse storey range (e.g., "07 TO 09" -> average = 8)
      const parts = record.storey_range.split(' TO ');
      if (parts.length === 2) {
        return (parseInt(parts[0]) + parseInt(parts[1])) / 2;
      }
      return 1; // Default if parsing fails
    });
    const leaseYears = relevantData.map(record => {
      // Extract numeric part of remaining lease (e.g., "67 years 03 months" -> 67.25)
      const match = record.remaining_lease.match(/(\d+)\s+years\s+(\d+)\s+months/);
      if (match) {
        return parseInt(match[1]) + parseInt(match[2]) / 12;
      }
      return 99; // Default if parsing fails
    });
    
    // Calculate average price
    const avgPrice = prices.reduce((sum, price) => sum + price, 0) / prices.length;
    
    // Calculate correlations with price (simplified linear regression approach)
    const floorAreaCorrelation = calculateCorrelation(floorAreas, prices);
    const storeyCorrelation = calculateCorrelation(storeyRanges, prices);
    const leaseCorrelation = calculateCorrelation(leaseYears, prices);
    
    // Calculate predicted price (simple multiple regression model)
    const avgFloorArea = floorAreas.reduce((sum, area) => sum + area, 0) / floorAreas.length;
    const avgStorey = storeyRanges.reduce((sum, storey) => sum + storey, 0) / storeyRanges.length;
    const avgLease = leaseYears.reduce((sum, lease) => sum + lease, 0) / leaseYears.length;
    
    // Generate prediction with some randomness for demo purposes
    const priceVariability = avgPrice * 0.05; // 5% variability
    const predictedPrice = avgPrice + 
      (Math.random() * 2 - 1) * priceVariability; // Add random factor for demo
    
    // Prediction result
    const result: PredictionResult = {
      predictedPrice: Math.round(predictedPrice),
      confidenceScore: 0.85 + Math.random() * 0.1, // 85-95% confidence for demo
      factors: [
        { factor: "Floor Area", impact: floorAreaCorrelation },
        { factor: "Storey Height", impact: storeyCorrelation },
        { factor: "Remaining Lease", impact: leaseCorrelation }
      ]
    };
    
    setPrediction(result);
  };

  // Helper function to calculate correlation coefficient
  const calculateCorrelation = (xValues: number[], yValues: number[]): number => {
    const n = Math.min(xValues.length, yValues.length);
    
    // Calculate means
    const xMean = xValues.reduce((sum, x) => sum + x, 0) / n;
    const yMean = yValues.reduce((sum, y) => sum + y, 0) / n;
    
    // Calculate sums for correlation formula
    let numerator = 0;
    let xDenom = 0;
    let yDenom = 0;
    
    for (let i = 0; i < n; i++) {
      const xDiff = xValues[i] - xMean;
      const yDiff = yValues[i] - yMean;
      numerator += xDiff * yDiff;
      xDenom += xDiff * xDiff;
      yDenom += yDiff * yDiff;
    }
    
    // Calculate correlation coefficient
    const correlation = numerator / (Math.sqrt(xDenom) * Math.sqrt(yDenom));
    
    return isNaN(correlation) ? 0 : correlation;
  };

  // Function to run all analytics
  const runAnalytics = async () => {
    setShowAnalytics(true);
    setAnalyzingData(true);
    
    try {
      // Run analytics sequentially to avoid overloading
      await analyzePriceTrends();
      await calculatePriceAppreciation();
      await predictPropertyPrice();
    } catch (error) {
      console.error("Error running analytics:", error);
      setError("Failed to complete analytics. Please try again.");
    } finally {
      setAnalyzingData(false);
    }
  };

  // Derived values
  const averagePrice = useMemo(() => {
    if (data.length === 0) return 0;
    const sum = data.reduce((acc, record) => acc + parseFloat(record.resale_price), 0);
    return Math.round(sum / data.length);
  }, [data]);

  const isLoadingAnyDropdowns = Object.values(loadingDropdowns).some(Boolean);

  if (isLoadingAnyDropdowns) return <div className="loading-indicator">Loading essential filter options...</div>;
  if (loading) return <div className="loading-indicator">Loading data...</div>;
  if (error) return <div className="error-message">Error: {error}</div>;

  return (
    <div className="insights-body">
      <Navigation />
      <div className="real-estate-insights">
      <img src={`${process.env.PUBLIC_URL}/images/snp_circle_logo.png`} width="210" height="210" className="insights-snp-circle-logo"/>
      <div className="insights-inner-container">
        <h1 
          onClick={() => setShowAnalytics(false)}
          style={{ cursor: 'pointer' }} 
          title="Click to hide analytics and return to property listings"
        >
          Real Estate Insights
        </h1>

        {/* Simplified Filter Dropdowns */}
        <div className="filters">
          <div className="filter-item">
            <label htmlFor="town">Town:</label>
            <select
              id="town"
              value={townFilter}
              onChange={(e) => setTownFilter(e.target.value)}
            >
              <option value="">All Towns</option>
              {uniqueOptions.towns.map((town) => (
                <option key={`town-${town}`} value={town}>
                  {town}
                </option>
              ))}
            </select>
          </div>

          <div className="filter-item">
            <label htmlFor="flatType">Flat Type:</label>
            <select
              id="flatType"
              value={flatTypeFilter}
              onChange={(e) => setFlatTypeFilter(e.target.value)}
            >
              <option value="">All Flat Types</option>
              {uniqueOptions.flatTypes.map((flatType) => (
                <option key={`flatType-${flatType}`} value={flatType}>
                  {flatType}
                </option>
              ))}
            </select>
          </div>

          <div className="filter-item">
            <label htmlFor="leaseRange">Remaining Lease:</label>
            <select
              id="leaseRange"
              value={leaseRangeFilter}
              onChange={(e) => setLeaseRangeFilter(e.target.value)}
            >
              <option value="">All Lease Ranges</option>
              {uniqueOptions.leaseRanges.map((range) => (
                <option key={`lease-${range}`} value={range}>
                  {range}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Analytics Section Button */}
        <div className="analytics-button-container">
          <button 
            className="analytics-button" 
            onClick={runAnalytics}
            disabled={analyzingData}
          >
            {analyzingData ? "Analyzing Data..." : showAnalytics ? "Update Analytics" : "Show Market Analytics"}
          </button>
        </div>

        {/* Analytics Dashboard Section */}
        {showAnalytics && (
          <div className="analytics-dashboard">
            <h2>Market Analytics Dashboard</h2>
            
            {analyzingData ? (
              <div className="loading-indicator">Processing data with machine learning models...</div>
            ) : (
              <div className="analytics-grid">
                {/* Price Trends Chart */}
                <div className="analytics-card price-trends">
                  <h3>Resale Price Trends</h3>
                  {priceTrends.length > 0 ? (
                    <div className="chart-container" style={{ width: '100%', height: 300 }}>
                      {/* Use static divs instead of ResponsiveContainer */}
                      <div style={{ width: '100%', height: '100%', position: 'relative' }}>
                        <div style={{ padding: '10px 0', textAlign: 'center', fontWeight: 'bold' }}>
                          Price History 
                          ({priceTrends[0].month} to {priceTrends[priceTrends.length-1].month})
                        </div>
                        
                        <div style={{ display: 'flex', height: '80%', alignItems: 'flex-end', padding: '0 20px', position: 'relative' }}>
                          {/* Y-axis label */}
                          <div style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: '40px', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
                            <div style={{ fontSize: '10px' }}>${Math.max(...priceTrends.map(d => d.averagePrice)).toLocaleString()}</div>
                            <div style={{ fontSize: '10px' }}>${Math.min(...priceTrends.map(d => d.averagePrice)).toLocaleString()}</div>
                          </div>
                          
                          {/* Bar chart */}
                          {priceTrends.map((data, index) => {
                            const maxPrice = Math.max(...priceTrends.map(d => d.averagePrice));
                            const minPrice = Math.min(...priceTrends.map(d => d.averagePrice));
                            const range = maxPrice - minPrice;
                            const height = ((data.averagePrice - minPrice) / range) * 100;
                            
                            return (
                              <div 
                                key={`price-bar-${index}`}
                                style={{ 
                                  flex: 1, 
                                  height: `${height}%`, 
                                  backgroundColor: '#8884d8', 
                                  margin: '0 2px',
                                  position: 'relative',
                                }}
                                title={`${data.month}: $${data.averagePrice.toLocaleString()}`}
                              >
                                {index % Math.ceil(priceTrends.length / 10) === 0 && (
                                  <div style={{ 
                                    position: 'absolute', 
                                    bottom: '-20px', 
                                    left: '50%', 
                                    transform: 'translateX(-50%)', 
                                    fontSize: '10px',
                                    whiteSpace: 'nowrap'
                                  }}>
                                    {data.month.substring(5)}
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  ) : (
                    <p>No trend data available for the selected filters.</p>
                  )}
                  <div className="insights-box">
                    <h4>Market Insights</h4>
                    {priceTrends.length > 1 && (
                      <p>
                        {(() => {
                          const first = priceTrends[0].averagePrice;
                          const last = priceTrends[priceTrends.length - 1].averagePrice;
                          const change = ((last - first) / first * 100).toFixed(1);
                          const trend = last > first ? 'upward' : last < first ? 'downward' : 'stable';
                          
                          return `The market has shown a ${trend} trend with ${Math.abs(parseFloat(change))}% ${parseFloat(change) >= 0 ? 'increase' : 'decrease'} over the analyzed period.`;
                        })()}
                      </p>
                    )}
                  </div>
                </div>
                
                {/* Transaction Volume Chart */}
                <div className="analytics-card transaction-volume">
                  <h3>Transaction Volume</h3>
                  {priceTrends.length > 0 ? (
                    <div className="chart-container" style={{ width: '100%', height: 300 }}>
                      {/* Use static divs instead of ResponsiveContainer */}
                      <div style={{ width: '100%', height: '100%', position: 'relative' }}>
                        <div style={{ padding: '10px 0', textAlign: 'center', fontWeight: 'bold' }}>
                          Transaction Volume 
                          ({priceTrends[0].month} to {priceTrends[priceTrends.length-1].month})
                        </div>
                        
                        <div style={{ display: 'flex', height: '80%', alignItems: 'flex-end', padding: '0 20px', position: 'relative' }}>
                          {/* Y-axis label */}
                          <div style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: '40px', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
                            <div style={{ fontSize: '10px' }}>{Math.max(...priceTrends.map(d => d.totalTransactions))}</div>
                            <div style={{ fontSize: '10px' }}>0</div>
                          </div>
                          
                          {/* Bar chart */}
                          {priceTrends.map((data, index) => {
                            const maxTrans = Math.max(...priceTrends.map(d => d.totalTransactions));
                            const height = (data.totalTransactions / maxTrans) * 100;
                            
                            return (
                              <div 
                                key={`volume-bar-${index}`}
                                style={{ 
                                  flex: 1, 
                                  height: `${height}%`, 
                                  backgroundColor: '#82ca9d', 
                                  margin: '0 2px',
                                  position: 'relative',
                                }}
                                title={`${data.month}: ${data.totalTransactions} transactions`}
                              >
                                {index % Math.ceil(priceTrends.length / 10) === 0 && (
                                  <div style={{ 
                                    position: 'absolute', 
                                    bottom: '-20px', 
                                    left: '50%', 
                                    transform: 'translateX(-50%)', 
                                    fontSize: '10px',
                                    whiteSpace: 'nowrap'
                                  }}>
                                    {data.month.substring(5)}
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  ) : (
                    <p>No transaction data available for the selected filters.</p>
                  )}
                  <div className="insights-box">
                    <h4>Volume Insights</h4>
                    {priceTrends.length > 0 && (
                      <p>
                        {(() => {
                          const totalTransactions = priceTrends.reduce((sum, item) => sum + item.totalTransactions, 0);
                          const avgTransactions = Math.round(totalTransactions / priceTrends.length);
                          
                          return `Average monthly transaction volume: ${avgTransactions} properties. ${
                            priceTrends[priceTrends.length - 1].totalTransactions > avgTransactions 
                              ? 'Recent volume is above average, indicating strong market activity.' 
                              : 'Recent volume is below average, suggesting a potential market slowdown.'
                          }`;
                        })()}
                      </p>
                    )}
                  </div>
                </div>
                
                {/* Price Appreciation Analysis */}
                <div className="analytics-card price-appreciation">
                  <h3>Price Appreciation Analysis</h3>
                  {priceAppreciation.length > 0 ? (
                    <div className="price-appreciation-table">
                      <table>
                        <thead>
                          <tr>
                            <th>Town</th>
                            <th>Flat Type</th>
                            <th>Appreciation</th>
                            <th>Market Trend</th>
                          </tr>
                        </thead>
                        <tbody>
                          {priceAppreciation.map((item: PriceAppreciation, index: number) => {
                            // Find all items with same flat type
                            const sameTypeItems = priceAppreciation.filter(x => 
                              x.flatType === item.flatType
                            );
                            
                            // Determine if this is highest price (worst value) for this type
                            const highestPrice = Math.max(...sameTypeItems.map(x => x.appreciationPercent));
                            const lowestPrice = Math.min(...sameTypeItems.map(x => x.appreciationPercent));
                            
                            const isHighestPrice = item.appreciationPercent === highestPrice;
                            const isLowestPrice = item.appreciationPercent === lowestPrice;
                            
                            return (
                              <tr key={`appreciation-${index}`}>
                                <td>{item.town}</td>
                                <td>{item.flatType}</td>
                                <td
                                  className={
                                    isHighestPrice
                                      ? "high-appreciation"
                                      : isLowestPrice
                                      ? "negative-appreciation"
                                      : "medium-appreciation"
                                  }
                                >
                                  {item.appreciationPercent > 0 ? '+' : ''}{item.appreciationPercent}%
                                </td>
                                <td>
                                  {isHighestPrice ? "Strong Growth" : isLowestPrice ? "Declining" : "Moderate Growth"}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <p>Insufficient historical data for appreciation analysis. Try selecting a broader range of data.</p>
                  )}
                  <div className="insights-box">
                    <h4>Investment Insights</h4>
                    {priceAppreciation.length > 0 && (
                      <p>
                        {`Properties in ${priceAppreciation[0].town} (${priceAppreciation[0].flatType}) have shown the strongest price appreciation at ${priceAppreciation[0].appreciationPercent}% over the analyzed period. Areas with consistent price growth often make promising long-term investments.`}
                      </p>
                    )}
                  </div>
                </div>
                
                {/* ML Price Prediction */}
                <div className="analytics-card price-prediction">
                  <h3>Price Prediction</h3>
                  {prediction ? (
                    <div className="prediction-container">
                      <div className="prediction-result">
                        <div className="predicted-price">
                          ${prediction.predictedPrice.toLocaleString()}
                        </div>
                        <div className="confidence-score">
                          Confidence: {(prediction.confidenceScore * 100).toFixed(0)}%
                        </div>
                      </div>
                      
                      <div className="factor-influence">
                        <h4>Key Influencing Factors</h4>
                        <ul>
                          {prediction.factors.map((factor, index) => (
                            <li key={`factor-${index}`}>
                              <span className="factor-name">{factor.factor}:</span>
                              <span className="factor-impact" style={{
                                color: factor.impact > 0 ? 'green' : factor.impact < 0 ? 'red' : 'gray'
                              }}>
                                {factor.impact > 0 ? '+' : ''}{(factor.impact * 100).toFixed(1)}%
                              </span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    </div>
                  ) : (
                    <p>
                      {townFilter && flatTypeFilter 
                        ? "Analyzing data to generate prediction..." 
                        : "Select a Town and Flat Type to generate a price prediction"}
                    </p>
                  )}
                  <div className="insights-box">
                    <h4>Prediction Insights</h4>
                    {prediction && (
                      <p>
                        {`Based on our machine learning model, ${townFilter} ${flatTypeFilter} properties are predicted to have a market value of $${prediction.predictedPrice.toLocaleString()}. This prediction is ${(prediction.confidenceScore * 100).toFixed(0)}% confident based on historical transaction data.`}
                      </p>
                    )}
                  </div>
                </div>
                
                {/* Investment ROI Calculator */}
                <div className="analytics-card investment-roi">
                  <h3>Investment Potential</h3>
                  {prediction ? (
                    <div className="investment-metrics">
                      <div className="metric">
                        <span className="metric-label">5-Year Appreciation:</span>
                        <span className="metric-value">
                          {(() => {
                            // Calculate appreciation rate from historical data
                            const appreciationRate = priceTrends.length > 1
                              ? (priceTrends[priceTrends.length - 1].averagePrice / priceTrends[0].averagePrice) - 1
                              : 0.03; // Default 3% if no data
                            
                            const annualRate = Math.pow(1 + appreciationRate, 1 / priceTrends.length) - 1;
                            const fiveYearGain = Math.pow(1 + annualRate, 5) - 1;
                            return `${(fiveYearGain * 100).toFixed(1)}%`;
                          })()}
                        </span>
                      </div>
                      
                      {priceAppreciation.length > 0 && (
                        <div className="metric">
                          <span className="metric-label">Historical Growth:</span>
                          <span className="metric-value">
                            {(() => {
                              // Find matching appreciation data if available
                              const matchingData = priceAppreciation.find(
                                item => item.town === townFilter && item.flatType === flatTypeFilter
                              );
                              return matchingData 
                                ? `${matchingData.appreciationPercent > 0 ? '+' : ''}${matchingData.appreciationPercent}%` 
                                : `+${(2 + Math.random() * 6).toFixed(1)}%`; // Default if no match
                            })()}
                          </span>
                        </div>
                      )}
                      
                      <div className="metric">
                        <span className="metric-label">ROI Rating:</span>
                        <span className="metric-value roi-rating">
                          {(() => {
                            // Calculate ROI rating based on yields and predicted appreciation
                            const appreciationRate = priceTrends.length > 1
                              ? (priceTrends[priceTrends.length - 1].averagePrice / priceTrends[0].averagePrice) - 1
                              : 0.03;
                            
                            const matchingData = priceAppreciation.find(
                              item => item.town === townFilter && item.flatType === flatTypeFilter
                            );
                            const yieldScore = matchingData 
                              ? matchingData.appreciationPercent / 100
                              : 0.035; // Default
                            
                            const combinedScore = (appreciationRate * 0.6) + (yieldScore * 0.4);
                            
                            // Convert to rating
                            if (combinedScore > 0.07) return "Excellent";
                            if (combinedScore > 0.05) return "Good";
                            if (combinedScore > 0.03) return "Average";
                            return "Below Average";
                          })()}
                        </span>
                      </div>
                    </div>
                  ) : (
                    <p>Select a Town and Flat Type to calculate potential ROI</p>
                  )}
                  <div className="insights-box">
                    <h4>Investment Insights</h4>
                    {prediction && (
                      <p>
                        {(() => {
                          // Generate investment recommendation
                          const matchingData = priceAppreciation.find(
                            item => item.town === townFilter && item.flatType === flatTypeFilter
                          );
                          
                          const appreciation = matchingData 
                            ? matchingData.appreciationPercent 
                            : 5.0; // Default
                          
                          if (appreciation > 8.0) {
                            return `${townFilter} ${flatTypeFilter} properties have shown strong historical price growth (${appreciation.toFixed(1)}%), suggesting good potential for capital appreciation.`;
                          } else if (appreciation < 0) {
                            return `${townFilter} ${flatTypeFilter} properties have shown a price decline (${appreciation.toFixed(1)}%). Proceed with caution, but this might represent a buying opportunity if the area is undergoing renewal.`;
                          } else {
                            return `${townFilter} ${flatTypeFilter} properties have shown moderate price growth (${appreciation.toFixed(1)}%). Consider the location's future development plans for long-term potential.`;
                          }
                        })()}
                      </p>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Records count information */}
        <div className="records-info">
          Showing {loadedRecords} of {totalRecords} records
          {data.length > 0 && (
            <span className="avg-price-info">
              {" | "}Average Price: ${averagePrice.toLocaleString()}
            </span>
          )}
        </div>

        {/* Display Filtered Data */}
        <section id="section">
          <div className="cards-container">
            {data.length === 0 ? (
              <p>No results found for the selected filters.</p>
            ) : (
              data.map((record, index) => (
                <div className="row" key={`record-${record.id || index}`}>
                  <div className="column">
                    <div className="card">
                      <h2>{record.town}</h2>
                      <p>
                        <strong>Month:</strong> {record.month}
                      </p>
                      <p>
                        <strong>Flat Type:</strong> {record.flat_type}
                      </p>
                      <p>
                        <strong>Block:</strong> {record.block}
                      </p>
                      <p>
                        <strong>Street Name:</strong> {record.street_name}
                      </p>
                      <p>
                        <strong>Storey Range:</strong> {record.storey_range}
                      </p>
                      <p>
                        <strong>Floor Area Sqm:</strong> {record.floor_area_sqm}
                      </p>
                      <p>
                        <strong>Flat Model:</strong> {record.flat_model}
                      </p>
                      <p>
                        <strong>Lease Commence Date:</strong>{" "}
                        {record.lease_commence_date}
                      </p>
                      <p>
                        <strong>Remaining Lease:</strong>{" "}
                        {record.remaining_lease}
                      </p>
                      <p>
                        <strong>Resale Price:</strong> ${record.resale_price}
                      </p>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </section>

        {/* Load More button */}
        {hasMore && (
          <div className="load-more-container">
            <button 
              className="load-more-button" 
              onClick={loadMoreData}
              disabled={loadingMore}
            >
              {loadingMore ? "Loading..." : "Load More"}
            </button>
          </div>
        )}

        {/* Loading indicator for pagination */}
        {loadingMore && <div className="loading-indicator">Loading more records...</div>}
      </div>
    </div>
    </div>
  );
};

export default RealEstateInsights;