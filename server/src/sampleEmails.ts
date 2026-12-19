import type { RawEmail } from "./types";

const DAY = 86_400_000;

/**
 * Builds a realistic inbox relative to `now`, so "upcoming" and "past" always make sense
 * whenever the app is seeded. Dates in bodies are written as "January 5, 2027".
 */
export function buildSampleEmails(now: Date = new Date()): RawEmail[] {
  const ago = (days: number) => new Date(now.getTime() - days * DAY);
  const D = (offset: number) =>
    new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + offset, 12)).toLocaleDateString("en-US", {
      timeZone: "UTC", year: "numeric", month: "long", day: "numeric",
    });

  let n = 0;
  const mail = (
    daysAgo: number, thread: string, fromName: string, fromAddress: string, subject: string, body: string, labels: string[] = ["INBOX"],
  ): RawEmail => ({
    externalId: `sample-${String(++n).padStart(3, "0")}`,
    threadId: thread, fromName, fromAddress, subject, body: body.trim(), receivedAt: ago(daysAgo), labels,
  });

  return [
    // ---- Nexus Dev Summit: a full conference thread that is now over ----
    mail(75, "nexus", "Nexus Dev Summit", "hello@nexusdevsummit.example", "You're invited: Nexus Dev Summit 2026",
      `Hi,\n\nNexus Dev Summit, our annual developer conference, is back! Join 2,000 developers on ${D(-30)} for talks on web performance, platform engineering and developer tooling.\n\nEarly-bird tickets (30% off) are available until ${D(-60)}.\n\nRegister at nexusdevsummit.example/register\n\nThe Nexus team`),
    mail(70, "nexus", "Nexus Dev Summit", "billing@nexusdevsummit.example", "Receipt: Nexus Dev Summit 2026 student ticket",
      `Thanks for registering!\n\nOrder #ND-88213\nStudent ticket x1: $59.00\nPaid by card ending 4421.\n\nYour conference ticket QR code will be emailed one week before the event on ${D(-30)}.`),
    mail(62, "nexus", "Nexus Dev Summit", "hello@nexusdevsummit.example", "Reminder: workshop signups close soon",
      `Workshop seats are limited. Sign up for hands-on sessions before ${D(-55)}. Attendees who already hold a ticket can add workshops from their dashboard.`),
    mail(40, "nexus", "Nexus Dev Summit", "hello@nexusdevsummit.example", "Your Nexus Dev Summit schedule and venue details",
      `See you on ${D(-30)}! Doors open at 8:30 AM at the Harbor Convention Center. Bring your QR code and a photo ID. The full schedule is attached to this message.`),
    mail(28, "nexus", "Nexus Dev Summit", "hello@nexusdevsummit.example", "Thanks for attending! Slides and recordings",
      `Thank you for joining the Nexus Dev Summit conference. Slides and recordings from all talks are now available in the attendee portal. We'd love your feedback; the survey stays open until ${D(-14)}.`),

    // ---- Applied ML Conference: upcoming, with open deadlines ----
    mail(12, "amlc", "Applied ML Conference", "registration@amlc.example", "Early-bird registration open: Applied ML Conference",
      `The Applied ML Conference takes place from ${D(45)} in Berlin. Early-bird student registration is $120 and closes on ${D(5)}. After that the price rises to $210.\n\nRegister: amlc.example/register`),
    mail(6, "amlc", "Priya Nair", "volunteers@amlc.example", "Call for student volunteers: Applied ML Conference",
      `Hi,\n\nWe're looking for student volunteers for AMLC. Volunteers receive free registration. Please submit the volunteer form by ${D(9)} and tell us your availability for ${D(45)}.\n\nPriya, Volunteer Coordinator`),
    mail(20, "cloudscale26", "CloudScale Conf", "info@cloudscaleconf.example", "Save the date: CloudScale Conf 2026",
      `CloudScale Conf returns on ${D(90)}. Call for proposals opens soon. Tickets go on sale in the new year.`),
    mail(400, "cloudscale25", "CloudScale Conf", "info@cloudscaleconf.example", "CloudScale Conf 2025: recap and highlights",
      `Thanks to everyone who joined us. Catch up on the highlights from last year's keynote and see photos from the event.`),

    // ---- Jobs and internships ----
    mail(18, "orbital", "Orbital Labs Careers", "careers@orbitallabs.example", "We received your application: Software Engineering Intern",
      `Hi,\n\nThanks for applying to the Software Engineering Internship at Orbital Labs. Our recruiting team will review your application and be in touch.`),
    mail(4, "orbital", "Dana Whitfield", "dana.whitfield@orbitallabs.example", "Interview invitation: Software Engineering Intern at Orbital Labs",
      `Hi,\n\nWe'd like to invite you to a 45-minute technical interview on ${D(3)} at 2:00 PM (video call). Please confirm your availability by ${D(1)} by replying to this email.\n\nTopics: data structures, a short coding exercise and your project experience.\n\nBest,\nDana Whitfield, Technical Recruiter, Orbital Labs`),
    mail(55, "brightpath", "Brightpath Recruiting", "no-reply@brightpath.example", "Update on your application to Brightpath",
      `Thank you for your interest in Brightpath. After careful consideration we've decided to move forward with other candidates. We wish you the best in your search.`),
    mail(90, "jobboard", "JobBoard Weekly", "digest@jobboard.example", "12 new roles that match your profile",
      `New this week: Backend Intern at Finley Systems, Junior Data Engineer at Glint, Frontend Developer at Nimbus. Apply before ${D(-85)} to be considered in this round.`),
    mail(130, "finley", "Marcus Cole", "marcus.cole@finleysystems.example", "Opportunity at Finley Systems",
      `Hi, I came across your profile and thought you might be a fit for our backend team. Would you be open to a quick chat? No worries if not.`),
    mail(10, "careerfair", "University Career Center", "careers@university.example", "Campus Career Fair: register now",
      `The Spring Career Fair is on ${D(14)} in the Student Union. Over 60 employers will attend. Register by ${D(10)} to get priority access and upload your resume in the portal.`),

    // ---- Newsletters ----
    mail(3, "pragdev", "The Pragmatic Dev Weekly", "editor@pragdev.example", "Issue #212: testing strategies that scale",
      `This week: why integration tests beat mocks, a deep dive into database indexing, and five small habits of productive engineers.`),
    mail(200, "pragdev", "The Pragmatic Dev Weekly", "editor@pragdev.example", "Issue #180: monorepos explained",
      `This week: monorepos vs polyrepos, a guide to semantic versioning, and our favourite terminal tools.`),
    mail(150, "bytesized", "ByteSized AI", "news@bytesized.example", "Top AI stories of the month",
      `New open-weight models, a survey on retrieval-augmented generation, and why evaluation is the hardest part of LLM apps.`),
    mail(95, "codecraft", "CodeCraft Digest", "digest@codecraft.example", "Your monthly digest: 8 articles worth reading",
      `Articles on clean architecture, Rust for beginners and API design. Unsubscribe at any time.`),
    mail(220, "notenest", "NoteNest", "updates@notenest.example", "What's new in NoteNest 4.2",
      `Dark mode improvements, faster sync and a new template gallery. Update the app to get the latest release.`),

    // ---- Receipts and confirmations ----
    mail(140, "bookbarn", "BookBarn", "orders@bookbarn.example", "Your order has shipped: Designing Data-Intensive Apps",
      `Order #BB-30912 shipped. Total: $38.40. Estimated delivery ${D(-135)}. Track your package with the link below.`),
    mail(6, "streambox", "StreamBox", "billing@streambox.example", "Your subscription renews soon",
      `Your StreamBox Premium plan ($9.99/month) will renew automatically on ${D(6)}. To cancel or change plans, visit Account Settings before the renewal date.`),
    mail(25, "flight", "SkyWays", "bookings@skyways.example", "Booking confirmed: flight to Berlin",
      `Booking reference QX7F2L. Departing ${D(40)}, 9:15 AM. Check-in opens 24 hours before departure. Please keep this email for your records.`),
    mail(85, "repair", "FixIt Laptop Care", "service@fixit.example", "Invoice paid: screen replacement",
      `Thank you. Invoice #FX-1182 for $119.00 has been paid. Your repair carries a 90-day warranty until ${D(-5)}.`),
    mail(160, "food", "QuickBite", "receipts@quickbite.example", "Your QuickBite receipt",
      `Order total $14.80. Thanks for ordering with QuickBite!`),

    // ---- Personal ----
    mail(2, "mom", "Mom", "mom.sharma@mail.example", "Sunday dinner?",
      `Hi sweetheart, are you coming for dinner on ${D(4)}? Your aunt is visiting and everyone wants to see you. Let me know by tomorrow so I can plan the food.`),
    mail(9, "hack", "Arjun Rao", "arjun.rao@mail.example", "Hackathon team?",
      `Hey! The campus hackathon is on ${D(21)} and I'm putting a team together. You in? Team registration closes ${D(7)}. We could build something with email and LLMs.`),
    mail(3, "rent", "Sam (roommate)", "sam.lee@mail.example", "Rent split for this month",
      `Hey, rent is due on ${D(3)}. Your share is $640. Can you send it by then? Thanks!`),
    mail(210, "trip", "Meera", "meera.k@mail.example", "Photos from the trip!",
      `Finally got the photos sorted. Here's the shared album. The sunset one is my favourite.`),

    // ---- Academic ----
    mail(5, "cs301", "Prof. Mehta", "mehta@university.example", "CS301 Assignment 3 reminder",
      `Dear students, Assignment 3 (database design project) is due on ${D(2)} at 11:59 PM. Submit through the course portal. Late submissions lose 10% per day.`),
    mail(7, "registrar", "Registrar's Office", "registrar@university.example", "Course registration window closing",
      `The registration window for next semester closes on ${D(8)}. Students who have not registered must complete their course selection and clear any holds before then.`),
    mail(45, "scholar", "Scholarship Committee", "scholarships@university.example", "Merit scholarship: application deadline",
      `The merit scholarship application deadline is ${D(-15)}. Submit your transcript, a personal statement and one recommendation letter via the portal.`),

    // ---- Old or irrelevant ----
    mail(104, "promo", "ShopSphere", "deals@shopsphere.example", "48-hour flash sale: 30% off with code SAVE30",
      `Our biggest sale of the season! Use code SAVE30 at checkout. Offer ends ${D(-102)}.`),
    mail(80, "webinar", "DevAcademy", "events@devacademy.example", "Webinar tomorrow: Intro to Kubernetes",
      `Join our free live webinar on ${D(-70)} at 6 PM. Registrants will receive the recording afterwards.`),
    mail(60, "otp", "AccountGuard", "security@accountguard.example", "Your verification code is 482913",
      `Use this code to finish signing in. It expires in 10 minutes. If you didn't request it, you can ignore this email.`),
    mail(33, "pkg", "ParcelPost", "notify@parcelpost.example", "Your package was delivered",
      `Your package was delivered to the front desk and signed for. Thanks for choosing ParcelPost.`),
  ];
}
