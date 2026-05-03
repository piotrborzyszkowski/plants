import app from './app';
import { config } from './config';

app.listen(config.port, () => {
  console.log(`plants-api listening on port ${config.port}`);
});
