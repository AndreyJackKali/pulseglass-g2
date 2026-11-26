import './styles.css';
import { PulseGlassApp } from './ui/appShell';

const root = document.getElementById('app');
if (root) {
  const app = new PulseGlassApp(root);
  void app.mount();
}
