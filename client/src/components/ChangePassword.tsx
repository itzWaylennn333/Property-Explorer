import React, { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import {
  getAuth,
  reauthenticateWithCredential,
  EmailAuthProvider,
  updatePassword,
} from "firebase/auth";
import { getFirestore, doc, getDoc } from "firebase/firestore";
import Navigation from "./Navigation";

const ChangePassword = () => {
  const [email, setEmail] = useState("");
  const [securityAnswer, setSecurityAnswer] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const [storedAnswer, setStoredAnswer] = useState("");
  const [error, setError] = useState("");
  const navigate = useNavigate();

  // Fetch the user's security question and answer from Firestore on page load
  useEffect(() => {
    const fetchSecurityQuestion = async () => {
      const auth = getAuth();
      const user = auth.currentUser;

      if (user) {
        const db = getFirestore();
        const userDocRef = doc(db, "users", user.uid);
        const userDoc = await getDoc(userDocRef);

        if (userDoc.exists()) {
          const data = userDoc.data();
          if (data?.securityQuestion?.answer) {
            setStoredAnswer(data.securityQuestion.answer); // Store the correct answer
            setEmail(user.email || ""); // Prefill email
          } else {
            setError("Security question not set.");
          }
        } else {
          setError("User not found.");
        }
      }
    };

    fetchSecurityQuestion();
  }, []);

  const handlePasswordChange = async () => {
    // Check for required fields and validate format
    if (!email || !securityAnswer || !newPassword || !currentPassword) {
      setError("Please fill in all fields.");
      return;
    }

    if (!validatePassword(newPassword)) {
      setError(
        "Password must be 8-18 characters long and include letters, numbers, and special characters."
      );
      return;
    }

    // Firebase: Reauthenticate the user using current password
    const auth = getAuth();
    const user = auth.currentUser;

    if (user) {
      try {
        // Reauthenticate user with current credentials (using current password)
        const credential = EmailAuthProvider.credential(email, currentPassword); // current password from user input
        await reauthenticateWithCredential(user, credential);

        // Check if the security answer is correct
        if (securityAnswer !== storedAnswer) {
          setError("Wrong answer to the security question.");
          return;
        }

        // Change the password
        await updatePassword(user, newPassword);
        alert("Password changed successfully!");
        navigate("/Profile"); // Navigate back to Profile page
      } catch (err: any) {
        // Firebase error handling
        console.error(err);
        if (err.code === "auth/wrong-password") {
          setError("Current password is incorrect.");
        } else if (err.code === "auth/invalid-credential") {
          setError("Invalid credential.");
        } else if (err.message) {
          setError(`Error: ${err.message}`);
        } else {
          setError("Error changing password. Please try again.");
        }
      }
    } else {
      setError("User is not authenticated.");
    }
  };

  const validatePassword = (password: string) => {
    const regex =
      /^(?=.*[a-zA-Z])(?=.*[0-9])(?=.*[!@#$%^&*])[A-Za-z0-9!@#$%^&*]{8,18}$/;
    return regex.test(password);
  };

  return (
    <div>
      <Navigation />
      <div className="change-password-container">
        <h2>Change Password</h2>
        {error && <p className="error">{error}</p>}
        <div>
          <label>Email</label>
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            disabled // Disable email field since it's pre-filled and cannot be changed
          />
        </div>
        <div>
          <label>Current Password</label>
          <input
            type="password"
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            required
          />
        </div>
        <div>
          <label>Security Question Answer</label>
          <input
            type="text"
            value={securityAnswer}
            onChange={(e) => setSecurityAnswer(e.target.value)}
            required
          />
        </div>
        <div>
          <label>New Password</label>
          <input
            type="password"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            required
          />
        </div>
        <button onClick={handlePasswordChange}>Submit</button>
        <button onClick={() => navigate("/Profile")}>
          Back to Profile Page
        </button>
      </div>
    </div>
  );
};

export default ChangePassword;
