import React, { useState, useRef, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { createUserWithEmailAndPassword } from 'firebase/auth';
import { doc, setDoc } from 'firebase/firestore';
import { auth, db } from '../firebase';
import '../styles/Auth.css';

const Register = () => {
  const navigate = useNavigate();
  const [formData, setFormData] = useState({
    email: '',
    username: '',
    password: '',
    confirmPassword: '',
    gender: '',
    securityQuestion: {
      question: '',
      answer: ''
    }
  });
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const errorRef = useRef<HTMLDivElement>(null);

  const securityQuestions = [
    "What was your first pet's name?",
    "What city were you born in?",
    "What is your mother's maiden name?",
    "What was your first school?",
    "What is your favorite book?"
  ];

  useEffect(() => {
    if (error && errorRef.current) {
      errorRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [error]);

  const onChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    const { name, value } = e.target;
    if (name === 'question' || name === 'answer') {
      setFormData({
        ...formData,
        securityQuestion: {
          ...formData.securityQuestion,
          [name]: value
        }
      });
    } else {
      setFormData({ ...formData, [name]: value });
    }
  };

  const validatePassword = (password: string) => {
    const regex =
      /^(?=.*[a-zA-Z])(?=.*[0-9])(?=.*[!@#$%^&*])[A-Za-z0-9!@#$%^&*]{8,18}$/;
    return regex.test(password);
  };

  const handleEmailValidation = (e: React.ChangeEvent<HTMLInputElement>) => {
    const email = e.target.value;
    const input = e.target as HTMLInputElement;
    
    if (validateEmail(email)) {
      // Clear the browser's validation message
      input.setCustomValidity('');
    } else {
      // Set an empty validation message to prevent browser tooltip 
      // but still mark as invalid for accessibility
      input.setCustomValidity(' ');
    }
  };

  const validateEmail = (email: string) => {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    return emailRegex.test(email);
  };

  const onSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError('');
    setSuccess('');

      if (!formData.email.trim()) {
        setError('Username is required');
        return;
      }

    if (!validateEmail(formData.email)) {
      setError('Invalid email format');
      return;
    }

    if (formData.password !== formData.confirmPassword) {
      setError('Passwords do not match');
      return;
    }

    if (!validatePassword(formData.password)) {
      setError('Password must be 8-18 characters long and include letters, numbers, and special characters.');
      return;
    }

    try {
      // First create the authentication user
      const userCredential = await createUserWithEmailAndPassword(
        auth,
        formData.email,
        formData.password
      );

      // Get the user token
      const token = await userCredential.user.getIdToken();

      // Then create the user document
      try {
        const userDocRef = doc(db, 'users', userCredential.user.uid);
        await setDoc(userDocRef, {
          username: formData.username,
          email: formData.email,
          gender: formData.gender,
          securityQuestion: formData.securityQuestion,
          preferences: [],
          lastActive: new Date().toISOString(),
          createdAt: new Date().toISOString(),
          uid: userCredential.user.uid
        }, { merge: true });

        localStorage.setItem('token', token);
        setSuccess('Registration successful! Redirecting to login...');
        setTimeout(() => navigate('/login'), 2000);
      } catch (firestoreError) {
        console.error('Firestore Error:', firestoreError);
        // If Firestore fails, delete the auth user
        await userCredential.user.delete();
        throw firestoreError;
      }
    } catch (err: any) {
      console.error('Registration error:', err);
      if (err.code === 'auth/email-already-in-use'){
        setError('Email already associated');
      }
      else{
      setError(err.message || 'Registration failed');
      }
    }
  };

  return (
    <div className='register-body-container'>
      <div className="register-auth-container">
        <div className="register-auth-card">
          <h1 className="auth-title">Create Account</h1>
          
          {error && (
            <div className="error-message-container" ref={errorRef}>
              <div className="error-message">{error}</div>
            </div>
          )}
          
          {success && <div className="success-message">{success}</div>}
          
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
                  placeholder="Email Address"
                  name="email"
                  value={formData.email}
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
                  type="text"
                  className="form-input"
                  placeholder="Username"
                  name="username"
                  value={formData.username}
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
                <select
                  className="form-input"
                  name="gender"
                  value={formData.gender}
                  onChange={onChange}
                  required
                >
                  <option value="">Select Gender</option>
                  <option value="male">Male</option>
                  <option value="female">Female</option>
                  <option value="other">Other</option>
                </select>
              </div>
            </div>
            
            <div className="box">
              <div className='dots'>
                <div className='dot'></div>
                <div className='dot'></div>
                <div className='dot'></div>
              </div>
              <div className="form-group">
                <select
                  className="form-input"
                  name="question"
                  value={formData.securityQuestion.question}
                  onChange={onChange}
                  required
                >
                  <option value="">Select Security Question</option>
                  {securityQuestions.map((question, index) => (
                    <option key={index} value={question}>{question}</option>
                  ))}
                </select>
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
                  type="text"
                  className="form-input"
                  placeholder="Security Answer"
                  name="answer"
                  value={formData.securityQuestion.answer}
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
                  placeholder="Password"
                  name="password"
                  value={formData.password}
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
                  placeholder="Confirm Password"
                  name="confirmPassword"
                  value={formData.confirmPassword}
                  onChange={onChange}
                  required
                />
              </div>
            </div>
            
            <button type="submit" className="register-submit-button">
              Create Account
            </button>
          </form>
          
          <div className="register-auth-link">
            Already have an account? <Link to="/login">Login here</Link>
          </div>
        </div>
      </div>
    </div>
  );
};

export default Register;