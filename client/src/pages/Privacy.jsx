import LegalPage, { Todo } from '../components/LegalPage.jsx';

const sections = [
  ['1. Who we are', <p key="a">BorrowBox is a campus item-sharing service operated by <Todo>PROJECT OWNER OR ORGANISATION NAME</Todo>. In this policy, "we" and "us" mean the operator of BorrowBox.</p>],
  ['2. Information we collect', <>
    <p>We collect only what the service needs to work.</p>
    <ul>
      <li><strong>Account and profile information:</strong> your name, email address, campus, and a password. Passwords are stored only as a salted bcrypt hash. We cannot read them.</li>
      <li><strong>Item listing information:</strong> titles, descriptions, categories, condition, pickup location or pickup point, loan limits, the dates you mark as unavailable, and the photos you upload.</li>
      <li><strong>Borrowing information:</strong> requests you send or receive, requested dates, optional messages, the pickup point agreed, and the dates a request was approved, handed over, due, and returned, including whether the return was on time.</li>
      <li><strong>Private messages:</strong> messages you exchange with the other student in an approved transaction.</li>
      <li><strong>Handover codes:</strong> when you create a code, we store only a keyed hash of it for at most 10 minutes of use. We never store the code itself.</li>
      <li><strong>Saved items and wanted posts:</strong> items you save for later, wanted-item posts you publish, and responses you send to other posts.</li>
      <li><strong>Notifications:</strong> short messages about activity on your account, such as a new request or message. They never contain message text or handover codes.</li>
      <li><strong>Reports:</strong> reports you submit about listings, including the reason and any details you add.</li>
      <li><strong>Technical data:</strong> sign-in cookies, a record of your active sign-ins (stored as a hashed identifier, not the token), and standard server logs such as IP address and request time, used to keep the service secure.</li>
    </ul>
    <p>We do not collect your location. BorrowBox never asks your browser for it.</p>
  </>],
  ['3. How we use information', <>
    <ul>
      <li>To create and secure your account and sign you in.</li>
      <li>To show listings, process borrow requests, verify handovers, and track due dates and returns.</li>
      <li>To let you and another student talk about a transaction, and to notify you of activity.</li>
      <li>To let administrators moderate listings and wanted posts, and handle reports and misuse.</li>
      <li>To show anonymous campus totals on the Impact page. These are counts only and contain no names or individual transactions.</li>
      <li>To keep the service secure and prevent abuse.</li>
    </ul>
    <p>We do not sell personal information and we do not use it for advertising.</p>
  </>],
  ['4. How information is stored', <p key="a">Account, listing, request, message, and notification data is stored in a MongoDB Atlas database. Item photos are stored with Cloudinary, a third-party image hosting service. Hosting locations: <Todo>DATABASE AND IMAGE HOSTING REGIONS</Todo>.</p>],
  ['5. Who can see your information', <>
    <ul>
      <li><strong>Everyone:</strong> your listings, and your name and campus next to them. Your email address is never shown to other users.</li>
      <li><strong>Signed-in students:</strong> wanted posts and responses show only your name and campus.</li>
      <li><strong>The other student in a transaction:</strong> your name, campus, and the messages you exchange in that transaction. Nothing else.</li>
      <li><strong>Administrators:</strong> can see account details (name, email, campus), listings, wanted posts, and reports, and can suspend accounts or remove content. Administrators cannot read private messages and cannot see handover codes. If you want a moderator to know about a problem in a conversation, tell them in a report.</li>
      <li><strong>Service providers:</strong> our database host, image host, and application host process data on our behalf.</li>
      <li><strong>Legal requirements:</strong> we may disclose information if required by law or to protect safety.</li>
    </ul>
  </>],
  ['6. Maps and OpenStreetMap', <p key="a">Pickup points can be shown on a map. The map loads only after you press "Show map". When it loads, your browser requests map tiles from OpenStreetMap, which can see your IP address, as with any website. We do not send OpenStreetMap your account details, and the map does not show where you are.</p>],
  ['7. Cookies', <p key="a">BorrowBox uses only essential cookies that keep you signed in. They are marked HTTP-only and are not readable by page scripts. We do not use advertising or analytics cookies.</p>],
  ['8. Security', <p key="a">We use hashed passwords, HTTPS, restricted cookies, session revocation on password change and suspension, rate limiting, input validation, and server-side permission checks. No system is perfectly secure, so please use a strong, unique password.</p>],
  ['9. How long we keep information', <>
    <ul>
      <li><strong>Account, listings, wanted posts, saved items:</strong> until you delete them or your account.</li>
      <li><strong>Private messages:</strong> deleted automatically 90 days after the transaction ends. If you delete your account, they are deleted immediately.</li>
      <li><strong>Notifications:</strong> deleted automatically after 90 days, or when you clear them.</li>
      <li><strong>Sign-in records:</strong> up to 7 days, or until you log out.</li>
      <li><strong>Completed borrowing records:</strong> kept so the other student keeps an accurate history and the campus totals stay correct. After you delete your account these records no longer show your name.</li>
      <li><strong>Administrator audit log:</strong> kept as a permanent record of moderation actions. It contains administrator names and short summaries, not message text.</li>
      <li><strong>Backups:</strong> may keep copies for up to <Todo>BACKUP RETENTION PERIOD</Todo>.</li>
    </ul>
  </>],
  ['10. Your rights and account deletion', <p key="a">You can update your name and campus on the Account page, change your password, and delete your account at any time. Deleting your account removes your profile, listings and their photos, messages, notifications, saved items, wanted posts, responses, unfinished requests, and reports you submitted. You cannot delete an account while you have an approved or active loan. To request a copy of your data or to raise another privacy request, contact us using the details below.</p>],
  ['11. Children', <p key="a">BorrowBox is intended for students of legal age to hold an account in their region, or with permission from their institution or guardian. <Todo>CONFIRM MINIMUM AGE</Todo></p>],
  ['12. Changes to this policy', <p key="a">We may update this policy. When we make significant changes we will update the effective date and notify users on the site.</p>],
  ['13. Contact', <p key="a">For privacy questions, contact <Todo>PRIVACY CONTACT EMAIL</Todo>. Postal address: <Todo>ADDRESS, IF APPLICABLE</Todo>.</p>],
];

export default function Privacy() { return <LegalPage title="Privacy Policy" sections={sections} />; }
