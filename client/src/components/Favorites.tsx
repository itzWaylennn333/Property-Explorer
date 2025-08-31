import React from 'react';
 import Navigation from './Navigation';
 import '../styles/Favorites.css';
 import { useNavigate } from 'react-router-dom';
 import { getUserFavorites, toggleFavorite as toggleFavoriteService } from '../services/favoritesService';
 import type { FavoriteItem, ResaleDataItem } from '../services/favoritesService';
 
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
 
 const Favorites = () => {
   const navigate = useNavigate();
   const [favorites, setFavorites] = React.useState<Record<string, FavoriteItem>>({});
   const [isLoading, setIsLoading] = React.useState(true);
 
   React.useEffect(() => {
     const loadFavorites = async () => {
       try {
         const userFavorites = await getUserFavorites();
         setFavorites(userFavorites);
       } catch (error) {
         console.error('Error loading favorites:', error);
       } finally {
         setIsLoading(false);
       }
     };
     loadFavorites();
   }, []);
 
   const removeFavorite = async (block: string, streetName: string) => {
     try {
       const updatedFavorites = await toggleFavoriteService(block, streetName);
       setFavorites(updatedFavorites);
     } catch (error) {
       console.error('Error removing favorite:', error);
     }
   };
 
   const viewOnMap = (block: string) => {
     navigate('/preference', { state: { highlightBlock: block } });
   };
 
   const favoritesList = Object.values(favorites).sort((a, b) => 
     new Date(b.dateAdded).getTime() - new Date(a.dateAdded).getTime()
   );
 
   if (isLoading) {
     return (
       <div className="favorites-page">
         <Navigation />
         <div className="favorites-content">
           <h1>Loading favorites...</h1>
         </div>
       </div>
     );
   }
 
   return (
     <div className="favorites-page">
       <Navigation />
       <div className="favorites-content">
       <img src={`${process.env.PUBLIC_URL}/images/snp_circle_logo.png`} width="210" height="210" className="favourites-snp-circle-logo"/>
         <h1>Favorite Properties</h1>
         {favoritesList.length === 0 ? (
           <div className="no-favorites">
             <p>You haven't added any properties to your favorites yet.</p>
             <button onClick={() => navigate('/preference')}>Browse Properties</button>
           </div>
         ) : (
           <div className="favorites-grid">
             {favoritesList.map(favorite => (
               <div key={favorite.block} className="favorite-card">
                 <div className="favorite-card-header">
                   <h2>Block {favorite.block}</h2>
                   <button 
                     className="remove-favorite" 
                     onClick={() => removeFavorite(favorite.block, favorite.street_name)}
                     title="Remove from favorites"
                   >
                     ×
                   </button>
                 </div>
                 <div className="favorite-card-content">
                   <p className="street-name">{favorite.street_name}</p>
                   {favorite.lastTransaction && (
                     <div className="last-transaction">
                       <h3>Last Transaction</h3>
                       <div className="transaction-details">
                         <p><strong>Date:</strong> {formatDate(favorite.lastTransaction.month)}</p>
                         <p><strong>Type:</strong> {favorite.lastTransaction.flat_type}</p>
                         <p><strong>Average Price:</strong> ${favorite.lastTransaction.resale_price.toLocaleString()}</p>
                         <p><strong>Floor Area:</strong> {favorite.lastTransaction.floor_area_sqm} sqm</p>
                         <p><strong>Storey Range:</strong> {favorite.lastTransaction.storey_range}</p>
                       </div>
                     </div>
                   )}
                   <button 
                     className="view-on-map-btn"
                     onClick={() => viewOnMap(favorite.block)}
                   >
                     View on Map
                   </button>
                 </div>
                 <div className="favorite-card-footer">
                   <p className="date-added">Added on {new Date(favorite.dateAdded).toLocaleDateString()}</p>
                 </div>
               </div>
             ))}
           </div>
         )}
       </div>
     </div>
   );
 };
 
 export default Favorites; 