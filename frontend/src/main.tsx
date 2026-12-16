import ReactDOM from 'react-dom/client';
import App from './App';
import './index.css';
import 'leaflet/dist/leaflet.css';
import './dashboard/base.css';
import './dashboard/navigation.css';
import './dashboard/board.css';
import './dashboard/records.css';
import './dashboard/settings.css';

ReactDOM.createRoot(document.getElementById('root')!).render(<App />);
