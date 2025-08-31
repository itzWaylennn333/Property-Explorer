const express = require('express');
const cors = require('cors');
import { Request, Response } from 'express';
import authRoutes from './routes/auth';

const app = express();
const PORT = process.env.PORT || 5000;

app.use(cors({
  origin: 'http://localhost:3000',
  credentials: true
}));
app.use(express.json());

app.use('/api/auth', authRoutes);

app.get('/api/test', (req: Request, res: Response) => {
  res.json({ message: 'API is working' });
});

app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});
