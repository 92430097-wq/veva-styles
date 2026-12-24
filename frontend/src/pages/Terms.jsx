/**
 * Terms of sale. Describes only what the site really does today; points the
 * shop owner still has to decide are marked with <ToConfirm>.
 */
import { Link } from 'react-router-dom';
import LegalPage, { StoreEmail, ToConfirm, useStore } from '../components/LegalPage';

export default function Terms() {
  const store = useStore();

  return (
    <LegalPage title="Terms of sale" updated="24 December 2026">
      <p>
        These terms apply when you create an account or place an order on the Veva Styles website.
      </p>

      <h2 className="h5 mt-4">The shop</h2>
      <p>
        Veva Styles{store.address ? <>, {store.address}</> : null}. Contact: <StoreEmail store={store} />.
        {' '}<ToConfirm>the shop's legal name and registration details, if any.</ToConfirm>
      </p>

      <h2 className="h5 mt-4">Your account</h2>
      <p>
        You need an account to order. Please give correct details and keep your password private.
        You can reset a forgotten password from the login page. We may deactivate an account that is misused.
      </p>

      <h2 className="h5 mt-4">Prices and products</h2>
      <p>
        Prices are shown in US dollars. The price you pay is the price shown when you place the order.
        Products are subject to availability: the site only lets you order what is in stock.
        {' '}<ToConfirm>whether delivery costs extra, and how much.</ToConfirm>
      </p>

      <h2 className="h5 mt-4">Orders</h2>
      <p>
        After you place an order you receive an email saying we received it, and you can follow its status
        (received, being prepared, on its way, delivered) in <Link to="/dashboard">My Account</Link>.
        We may cancel an order, for example if a product is no longer available; we will tell you by email.
      </p>

      <h2 className="h5 mt-4">Payment</h2>
      <p>Payment is cash on delivery. We do not take card payments on this website.</p>

      <h2 className="h5 mt-4">Delivery</h2>
      <p>
        We deliver to the address you give at checkout and may call the phone number on the order.
        {' '}<ToConfirm>the areas you deliver to and the usual delivery time.</ToConfirm>
      </p>

      <h2 className="h5 mt-4">Cancelling an order</h2>
      <p>
        You can cancel your order yourself in <Link to="/dashboard">My Account</Link> while it is still
        "received" (before we start preparing it). After that, please contact us.
      </p>

      <h2 className="h5 mt-4">Returns and exchanges</h2>
      <p>
        <ToConfirm>whether you accept returns or exchanges (for example a wrong size), within how many days, in what condition, and who pays the delivery.</ToConfirm>
      </p>

      <h2 className="h5 mt-4">Your data</h2>
      <p>How we use your personal information is explained in our <Link to="/privacy">privacy policy</Link>.</p>

      <h2 className="h5 mt-4">Changes and applicable law</h2>
      <p>
        We may update these terms; the version shown when you place an order applies to that order.
        {' '}<ToConfirm>that Lebanese law applies and which courts are competent.</ToConfirm>
      </p>
    </LegalPage>
  );
}
