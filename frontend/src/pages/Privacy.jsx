/**
 * Privacy policy. Describes only what the site really does today.
 * If the code changes (for example SMS, payments, analytics), update this page.
 */
import { Link } from 'react-router-dom';
import LegalPage, { StoreEmail, ToConfirm, useStore } from '../components/LegalPage';

export default function Privacy() {
  const store = useStore();

  return (
    <LegalPage title="Privacy policy" updated="24 December 2026">
      <p>
        This page explains what personal information Veva Styles collects when you use this website,
        why, who helps us process it, and how you can ask us to delete it.
      </p>

      <h2 className="h5 mt-4">Who we are</h2>
      <p>
        Veva Styles is a men's clothing shop{store.address ? <> in {store.address}</> : null}. You can reach us
        at <StoreEmail store={store} />.
      </p>

      <h2 className="h5 mt-4">What we collect</h2>
      <ul>
        <li>
          <strong>Your account:</strong> name, email address, phone number (optional) and password.
          The password is stored only as a one-way hash; nobody at the shop can read it.
        </li>
        <li>
          <strong>Your orders:</strong> the products, sizes, quantities and prices, the delivery address,
          the phone number for the delivery, the order status and the dates.
        </li>
        <li>
          <strong>Emails we send you:</strong> a record of each email (to whom, subject, sent or not, and the
          order details it contained), so we can resend it if it did not arrive. Password-reset links are
          never stored.
        </li>
        <li>
          <strong>Password reset:</strong> when you ask for a new password we keep a coded copy of the
          single-use link, when it was requested and from which IP address, to stop abuse.
        </li>
        <li>
          <strong>Technical logs:</strong> like most websites, our server keeps short request logs
          (IP address, page requested, browser type, time) to keep the site running and secure.
        </li>
      </ul>
      <p>
        We do <strong>not</strong> collect payment card details: payment is cash on delivery. We do not use
        advertising, analytics or tracking tools, and we do not sell your data.
      </p>

      <h2 className="h5 mt-4">What is stored in your browser</h2>
      <p>
        The site does not set cookies. It uses your browser's local storage for your shopping cart, for keeping
        you logged in, and for the shop's contact details, and session storage for one checkout reference that
        prevents a double order. You can remove all of it by logging out and clearing the site data in your browser.
      </p>

      <h2 className="h5 mt-4">Why we use it</h2>
      <ul>
        <li>to create and run your account and let you log in;</li>
        <li>to prepare, deliver and follow up your orders, and to contact you about them;</li>
        <li>to send you emails about your account and orders (welcome, order received, status changes,
          cancellation, password reset);</li>
        <li>to keep the site secure and to keep records of sales.</li>
      </ul>
      <p>We do not send newsletters or advertising emails.</p>

      <h2 className="h5 mt-4">Who processes it for us</h2>
      <p>We use these service providers. Each one only processes data to provide its service to us.</p>
      <ul>
        <li><strong>Neon</strong> (database), servers in Frankfurt, Germany: stores accounts and orders.</li>
        <li><strong>Render</strong> (website and server hosting), Frankfurt, Germany: runs the site and keeps the technical logs.</li>
        <li><strong>Google (Gmail)</strong>: sends the shop's emails from our Gmail account; copies of sent emails stay in that account.</li>
        <li><strong>Backblaze B2</strong> (backups), EU Central region: stores an encrypted copy of the database every night.</li>
        <li><strong>GitHub</strong> (GitHub Actions): runs the nightly backup job, which creates the encrypted copy and checks that it can be restored.</li>
        <li><strong>Google Fonts</strong> and <strong>Unsplash</strong> (product photos): your browser loads fonts and images from them, so they receive your IP address and browser details.</li>
      </ul>
      <p>
        Some of these providers are based outside Lebanon (in the European Union and the United States).
      </p>

      <h2 className="h5 mt-4">How long we keep it</h2>
      <ul>
        <li>Your account and orders: as long as your account exists, and order records for as long as we need them for accounting.
          {' '}<ToConfirm>how many years order records are kept.</ToConfirm></li>
        <li>Backups: kept by Backblaze without automatic deletion, encrypted.
          {' '}<ToConfirm>how long backups are kept, and that they are deleted after that time.</ToConfirm></li>
        <li>Technical logs: kept by Render for a limited time according to its own settings.</li>
      </ul>

      <h2 className="h5 mt-4">Your choices and deletion</h2>
      <p>
        You can see and change your name, email and phone in <Link to="/dashboard">My Account</Link>.
        To ask for a copy of your data, a correction, or the deletion of your account, write to <StoreEmail store={store} /> from
        the email address of your account. We will deactivate the account and remove or anonymise your personal details,
        except what we must keep for accounting, and confirm by email.
        {' '}<ToConfirm>the time within which you answer such requests (for example 30 days).</ToConfirm>
      </p>
      <p>
        <ToConfirm>which data-protection law applies to the shop (for example Lebanese Law No. 81/2018) and any rights it gives that should be named here.</ToConfirm>
      </p>

      <h2 className="h5 mt-4">Changes</h2>
      <p>If we change how we use your data, we will update this page and the date at the top.</p>

      <p className="mt-4">See also our <Link to="/terms">terms of sale</Link>.</p>
    </LegalPage>
  );
}
