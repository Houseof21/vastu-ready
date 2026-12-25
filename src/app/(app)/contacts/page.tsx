import type { Metadata } from "next";
import { Container } from "@/components/ui/primitives";
import { ContactsView } from "@/components/crm/contacts-view";

export const metadata: Metadata = { title: "Contacts" };

export default function ContactsPage() {
  return (
    <Container className="py-6">
      <ContactsView />
    </Container>
  );
}
