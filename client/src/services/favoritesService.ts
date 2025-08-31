import { db, auth } from '../firebase';
import { doc, setDoc, getDoc, deleteDoc, collection } from 'firebase/firestore';

export interface ResaleDataItem {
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

export interface FavoriteItem {
  block: string;
  street_name: string;
  lastTransaction?: ResaleDataItem;
  dateAdded: string;
}

export const getUserFavorites = async (): Promise<Record<string, FavoriteItem>> => {
  try {
    const user = auth.currentUser;
    if (!user) {
      throw new Error('No user logged in');
    }

    const userFavoritesDoc = doc(db, 'userFavorites', user.uid);
    const docSnap = await getDoc(userFavoritesDoc);

    if (docSnap.exists()) {
      return docSnap.data().favorites || {};
    }
    return {};
  } catch (error) {
    console.error('Error getting favorites:', error);
    return {};
  }
};

export const toggleFavorite = async (
  block: string,
  streetName: string,
  lastTransaction?: ResaleDataItem
): Promise<Record<string, FavoriteItem>> => {
  try {
    const user = auth.currentUser;
    if (!user) {
      throw new Error('No user logged in');
    }

    const userFavoritesDoc = doc(db, 'userFavorites', user.uid);
    const currentFavorites = await getUserFavorites();
    
    let updatedFavorites = { ...currentFavorites };

    if (updatedFavorites[block]) {
      // Remove the favorite
      const { [block]: removed, ...rest } = updatedFavorites;
      updatedFavorites = rest;
    } else {
      // Add the favorite
      updatedFavorites[block] = {
        block,
        street_name: streetName,
        lastTransaction,
        dateAdded: new Date().toISOString()
      };
    }

    // Always set the entire favorites object
    await setDoc(userFavoritesDoc, { favorites: updatedFavorites });
    return updatedFavorites;
  } catch (error) {
    console.error('Error toggling favorite:', error);
    throw error;
  }
};