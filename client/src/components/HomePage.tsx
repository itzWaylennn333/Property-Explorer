import React from 'react';
import { Link } from 'react-router-dom';
import Navigation from './Navigation';
import '../styles/HomePage.css';

const HomePage = () => {
  return (
    <div>
      <Navigation />
      <div className="home-container">
        <h1>Welcome to Smart Neighbourhood Planner</h1>
        <div className="content-section">
          <h2>Getting Started</h2>
          <p>Welcome to your dashboard. Here you can:</p>
          <ul>
            <li>
              <Link to="/map" className="feature-link">
                View Map - Explore Singapore's Real Estate
              </Link>
            </li>
            <li>
              <Link to="/real-estate-insights" className="real-estate-insights-link">
                Real Estate Insights
              </Link>
            </li>
            <li>
              <Link to="/favorites" className="feature-link">
                View Favorites - Save your favorite properties
              </Link>
            </li>
            <li>Preference</li>
            <li>Real Estate Insights</li>
            <li>
              <Link to="/preference" className="feature-link">
                Preferences - Set Your Property Preferences
              </Link>
            </li>
          </ul>
        </div>
      </div>
    </div>
  );
};

export default HomePage;