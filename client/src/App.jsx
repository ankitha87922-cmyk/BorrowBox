import { Suspense } from 'react';
import { Routes, Route } from 'react-router-dom';
import Layout from './components/Layout.jsx';
import LoadingScreen from './components/LoadingScreen.jsx';
import ProtectedRoute from './components/ProtectedRoute.jsx';
import Home from './pages/Home.jsx';
import Browse from './pages/Browse.jsx';
import ItemDetail from './pages/ItemDetail.jsx';
import ItemForm from './pages/ItemForm.jsx';
import Login from './pages/Login.jsx';
import Register from './pages/Register.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Account from './pages/Account.jsx';
import Admin from './pages/Admin.jsx';
import Privacy from './pages/Privacy.jsx';
import Terms from './pages/Terms.jsx';
import Transaction from './pages/Transaction.jsx';
import Notifications from './pages/Notifications.jsx';
import History from './pages/History.jsx';
import Impact from './pages/Impact.jsx';
import { WantedList, WantedForm, WantedDetail } from './pages/Wanted.jsx';
import NotFound from './pages/NotFound.jsx';
import { useAuth } from './context/AuthContext.jsx';

export default function App() {
  const { loading } = useAuth();
  if (loading) return <LoadingScreen />;
  return (
    <Suspense fallback={<LoadingScreen />}>
      <Routes>
        <Route element={<Layout />}>
          <Route index element={<Home />} />
          <Route path="browse" element={<Browse />} />
          <Route path="items/new" element={<ProtectedRoute><ItemForm /></ProtectedRoute>} />
          <Route path="items/:id" element={<ItemDetail />} />
          <Route path="items/:id/edit" element={<ProtectedRoute><ItemForm /></ProtectedRoute>} />
          <Route path="login" element={<Login />} />
          <Route path="register" element={<Register />} />
          <Route path="dashboard" element={<ProtectedRoute><Dashboard /></ProtectedRoute>} />
          <Route path="account" element={<ProtectedRoute><Account /></ProtectedRoute>} />
          <Route path="admin" element={<ProtectedRoute admin><Admin /></ProtectedRoute>} />
          <Route path="requests/:id" element={<ProtectedRoute><Transaction /></ProtectedRoute>} />
          <Route path="notifications" element={<ProtectedRoute><Notifications /></ProtectedRoute>} />
          <Route path="history" element={<ProtectedRoute><History /></ProtectedRoute>} />
          <Route path="wanted" element={<ProtectedRoute><WantedList /></ProtectedRoute>} />
          <Route path="wanted/new" element={<ProtectedRoute><WantedForm /></ProtectedRoute>} />
          <Route path="wanted/:id" element={<ProtectedRoute><WantedDetail /></ProtectedRoute>} />
          <Route path="wanted/:id/edit" element={<ProtectedRoute><WantedForm /></ProtectedRoute>} />
          <Route path="impact" element={<Impact />} />
          <Route path="privacy" element={<Privacy />} />
          <Route path="terms" element={<Terms />} />
          <Route path="*" element={<NotFound />} />
        </Route>
      </Routes>
    </Suspense>
  );
}
