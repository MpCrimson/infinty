import CheckoutClient from "./CheckoutClient";

export function generateStaticParams() {
  return Array.from({ length: 10 }, (_, i) => ({ id: String(i + 1) }));
}

export default function CheckoutPage() {
  return <CheckoutClient />;
}
