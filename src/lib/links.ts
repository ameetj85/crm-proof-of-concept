import "server-only";
import { ActionError, ownedBy, readableCompany, type CurrentUser } from "@/lib/access";
import { prisma } from "@/lib/prisma";

type Links = {
  leadId?: string | null;
  contactId?: string | null;
  dealId?: string | null;
  companyId?: string | null;
};

/**
 * Rejects links to records the user can't see. A link already on the record (`current`) is kept,
 * because a manager may have linked something the rep can't open.
 */
export async function assertLinks(user: CurrentUser, next: Links, current: Links = {}) {
  const { leadId, contactId, dealId, companyId } = next;
  if (leadId && leadId !== current.leadId) {
    const found = await prisma.lead.count({ where: { id: leadId, ...ownedBy(user) } });
    if (!found) throw new ActionError("Lead not found.");
  }
  if (contactId && contactId !== current.contactId) {
    const found = await prisma.contact.count({ where: { id: contactId, ...ownedBy(user) } });
    if (!found) throw new ActionError("Contact not found.");
  }
  if (dealId && dealId !== current.dealId) {
    const found = await prisma.deal.count({ where: { id: dealId, ...ownedBy(user) } });
    if (!found) throw new ActionError("Deal not found.");
  }
  if (companyId && companyId !== current.companyId) {
    const found = await prisma.company.count({
      where: { AND: [{ id: companyId }, readableCompany(user)] },
    });
    if (!found) throw new ActionError("Company not found.");
  }
}

export const tagConnect = (tags: string[]) => tags.map((name) => ({ where: { name }, create: { name } }));
