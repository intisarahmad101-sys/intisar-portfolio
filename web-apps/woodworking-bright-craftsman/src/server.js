import { createApp } from './app.js';
import { createMailer } from './lib/mailer.js';

const port = Number(process.env.PORT || 3000);
const mailer = createMailer();
const app = createApp({ mailer });

app.listen(port, () => {
  console.log(`Site running on http://localhost:${port} (email: ${mailer.mode === 'smtp' ? 'SMTP' : 'console only, set SMTP_HOST to send'})`);
});
