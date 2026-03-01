import { useState } from 'react';
import Auth from './components/Auth';
import Chat from './components/Chat';
import YouTubeChannelDownload from './components/YouTubeChannelDownload';
import './App.css';

const USER_STORAGE_KEY = 'chatapp_user';

function App() {
  const [user, setUser] = useState(() => {
    try {
      const raw = localStorage.getItem(USER_STORAGE_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return localStorage.getItem(USER_STORAGE_KEY) || null;
    }
  });
  const [activeTab, setActiveTab] = useState('chat');

  const handleLogin = (userData) => {
    const u = typeof userData === 'string' ? { username: userData, firstName: '', lastName: '' } : userData;
    localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(u));
    setUser(u);
  };

  const handleLogout = () => {
    localStorage.removeItem(USER_STORAGE_KEY);
    setUser(null);
  };

  if (!user) {
    return <Auth onLogin={handleLogin} />;
  }

  const username = typeof user === 'string' ? user : user.username;
  const firstName = typeof user === 'string' ? '' : (user.firstName || '');
  const lastName = typeof user === 'string' ? '' : (user.lastName || '');

  return (
    <div className="app-with-tabs">
      <nav className="app-tabs">
        <button
          type="button"
          className={activeTab === 'chat' ? 'active' : ''}
          onClick={() => setActiveTab('chat')}
        >
          Chat
        </button>
        <button
          type="button"
          className={activeTab === 'youtube' ? 'active' : ''}
          onClick={() => setActiveTab('youtube')}
        >
          YouTube Channel Download
        </button>
      </nav>
      <div className="app-tab-content">
        {activeTab === 'chat' && (
          <Chat username={username} firstName={firstName} lastName={lastName} onLogout={handleLogout} />
        )}
        {activeTab === 'youtube' && (
          <YouTubeChannelDownload username={username} onLogout={handleLogout} />
        )}
      </div>
    </div>
  );
}

export default App;
