import { Router } from 'express';
import { auth } from '../config/firebase-admin';

const router = Router();

// Verify Firebase token middleware
const verifyToken = async (req: any, res: any, next: any) => {
  const token = req.headers.authorization?.split('Bearer ')[1];
  
  if (!token) {
    return res.status(401).json({ message: 'No token provided' });
  }

  try {
    const decodedToken = await auth.verifyIdToken(token);
    req.user = decodedToken;
    next();
  } catch (error) {
    res.status(401).json({ message: 'Invalid token' });
  }
};

// Protected route example
router.get('/user', verifyToken, async (req: any, res: any) => {
  try {
    const user = await auth.getUser(req.user.uid);
    res.json({ user });
  } catch (error) {
    res.status(500).json({ message: 'Error fetching user data' });
  }
});

export default router;
