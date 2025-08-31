import React from 'react';
import ReactDOM from 'react-dom';
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import Login from './components/Login';
import Register from './components/Register';
import HomePage from './components/HomePage';
import PrivateRoute from './components/PrivateRoute';
import ForgotPassword from './components/ForgotPassword';
import MapView from './components/MapView';
import Profile from './components/Profile';
import RealEstateInsights from './components/RealEstateInsights';
import Favorites from './components/Favorites';
import Preference from './components/Preference';

const App = () => {
  return (
    <Router>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/register" element={<Register />} />
        <Route path="/forgot-password" element={<ForgotPassword />} />
        <Route 
          path="/home" 
          element={
            <PrivateRoute>
              <Preference />
            </PrivateRoute>
          } 
        />
        <Route 
          path="" 
          element={
            <PrivateRoute>
              <Preference />
            </PrivateRoute>
          } 
        />
        <Route 
          path="/real-estate-insights" 
          element={
            <PrivateRoute>
              <RealEstateInsights />
            </PrivateRoute>
          } 
        />
        <Route 
          path="/favorites" 
          element={
            <PrivateRoute>
              <Favorites />
            </PrivateRoute>
          }
        />
        <Route
          path="/preference"
          element={<PrivateRoute><Preference /></PrivateRoute>}
        />
        <Route path="/" element={<Navigate to="/preference" replace />} />
        <Route path="/profile" element={<PrivateRoute><Profile /></PrivateRoute>} />
      </Routes>
    </Router>
  );
};

ReactDOM.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
  document.getElementById('root')
);
