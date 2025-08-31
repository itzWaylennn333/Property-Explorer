import React, { useState, useEffect, useRef } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { signInWithEmailAndPassword } from 'firebase/auth';
import { auth } from '../firebase';
import '../styles/Auth.css';


const Login = () => {
  const navigate = useNavigate();
  const errorRef = useRef<HTMLDivElement>(null);
  const [formData, setFormData] = useState({
    email: '',
    password: '',
  });
  const [error, setError] = useState('');
 
  useEffect(() => {
    if (localStorage.getItem('token')) {
      navigate('/home');
    }
  }, [navigate]);

  // Scroll to error message when it appears
  useEffect(() => {
    if (error && errorRef.current) {
      errorRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [error]);


  const { email, password } = formData;


  const onChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
  };


  const onSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError('');

    // Check if email is empty
    if (!formData.email.trim()) {
      setError('Email is required');
      return;
    }

    // Check if password is empty
    if (!formData.password.trim()) {
      setError('Password is required');
      return;
    }
    
    try {
      console.log('Attempting login with:', { email: formData.email });
      const result = await signInWithEmailAndPassword(
        auth,
        formData.email,
        formData.password
      );
     
      const token = await result.user.getIdToken();
      localStorage.setItem('token', token);
      navigate('/home', { replace: true });
    } catch (err: any) {
      console.error('Login error:', err);
      let errorMessage = 'Login failed. Please try again.';
      switch (err.code) {
        case 'auth/invalid-email':
          errorMessage = 'Invalid email format';
          break;
        case 'auth/wrong-password':
          errorMessage = 'Incorrect password';
          break;
        case 'auth/invalid-credential':
          errorMessage = 'Invalid email or password';
          break;
      }
      setError(errorMessage);
    }
  };


  return (
    <body>
      <div className='body-container'>
        <div className="vertical-line-container">
          <div className="vertical-line">
          </div>
        </div>
        <div className="logo-and-images-container">
          <div className="logo-and-stickers">
          <img src={`${process.env.PUBLIC_URL}/images/ticket_sticker.png`} width="342" height="264" className="ticket-sticker"/>
          <img src={`${process.env.PUBLIC_URL}/images/smiley_face_sticker.png`} width="192" height="192" className="smiley-face-sticker"/>
          <img src={`${process.env.PUBLIC_URL}/images/snp_circle_logo.png`} width="330" height="330" className="snp-circle-logo"/>
          <img src={`${process.env.PUBLIC_URL}/images/blueberry_sticker.png`} width="314" height="329" className="blueberry-sticker"/>
        </div>
          <div className="forget-password-link">
            <img src={`${process.env.PUBLIC_URL}/images/right_tab.png`} width="252" height="100" className="right-tab-img"/>
            <Link to="/forgot-password" className="forgot-password-text">F o r g o t  P a s s w o r d ?</Link>
          </div>
          <div className="auth-container">
            <div className="auth-card">
              {error && <div className="error-message" ref={errorRef}>{error}</div>}
                <div className="email-and-password-input-group">
                  <form onSubmit={onSubmit} noValidate>
                    <div className="box">
                      <div className='dots'>
                        <div className='dot'></div>
                        <div className='dot'></div>
                        <div className='dot'></div>
                      </div>
                      <div className="form-group">
                        <input
                          type="email"  
                          className="form-input"
                          placeholder="Email:"    
                          name="email"
                          value={email}
                          onChange={onChange}
                          required
                        />
                      </div>
                    </div>
                    <div className="box">
                      <div className='dots'>
                        <div className='dot'></div>
                        <div className='dot'></div>
                        <div className='dot'></div>
                      </div>
                      <div className="form-group">
                        <input
                          type="password"
                          className="form-input"
                          placeholder="Password:"
                          name="password"
                          value={password}
                          onChange={onChange}
                          required
                        />
                      </div>
                    </div>
                    <button type="submit" className="submit-button">
                      Login
                    </button>
                  </form>
                </div>
              
              <div className="register-link">
                <Link to="/register">Register here</Link>
              </div>
            </div>
          </div>
        </div>
      </div>
    </body>
  );  
};


export default Login;