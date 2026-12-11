import LegalPage, { Todo } from '../components/LegalPage.jsx';

const sections = [
  ['1. About these terms', <p key="a">These terms govern your use of BorrowBox, a service that helps students on a campus lend and borrow items. BorrowBox is operated by <Todo>PROJECT OWNER OR ORGANISATION NAME</Todo>. By creating an account you agree to these terms and to the Privacy Policy.</p>],
  ['2. Eligibility and accounts', <ul key="a">
    <li>You must be a student or member of a campus community and old enough to enter this agreement. <Todo>CONFIRM ELIGIBILITY RULES</Todo></li>
    <li>Provide accurate information and keep it up to date.</li>
    <li>Keep your password private. You are responsible for activity on your account.</li>
    <li>One person may hold one account.</li>
  </ul>],
  ['3. Rules for listing items', <ul key="a">
    <li>You may list only items you own or have the right to lend.</li>
    <li>Photos must show the actual item. Descriptions must be accurate, including condition and any defects.</li>
    <li>Items must be safe, legal, and allowed on campus. Prohibited items include weapons, drugs, stolen goods, and anything unsafe or unlawful.</li>
    <li>Choose an official pickup point where one is available, or another public place on campus.</li>
    <li>If you block dates on your availability calendar, keep it up to date. Dates in an approved or active loan cannot be blocked.</li>
  </ul>],
  ['4. Wanted posts and responses', <ul key="a">
    <li>Post only items you genuinely need to borrow, and keep your posts accurate and polite.</li>
    <li>Do not post duplicate or spam posts, or use wanted posts to advertise, sell, or ask for money.</li>
    <li>If you respond to a post, attach only your own available listing. The person who posted must still make a normal borrow request.</li>
  </ul>],
  ['5. Borrowing responsibilities', <ul key="a">
    <li>Request only what you need, for dates and a period within the owner's limit.</li>
    <li>Use the item with care, for its intended purpose, and do not lend it on to anyone else.</li>
    <li>Tell the owner promptly if the item is lost, damaged, or stolen.</li>
  </ul>],
  ['6. Owner and borrower obligations', <ul key="a">
    <li><strong>Owners</strong> respond to requests in reasonable time, hand over the item as described, and confirm returns in BorrowBox.</li>
    <li><strong>Borrowers</strong> collect and return the item at the agreed place and treat the owner with respect.</li>
    <li>Use the private messages to agree on handover details.</li>
  </ul>],
  ['7. Handover codes', <ul key="a">
    <li>An item is recorded as handed over only when the owner enters the six-digit code that the borrower creates in person.</li>
    <li>Create a code only when you are physically with the owner and ready to take the item. Never send it in advance or share it with anyone else.</li>
    <li>Codes expire after 10 minutes, can be used once, and stop working after repeated wrong attempts.</li>
  </ul>],
  ['8. Private messages', <ul key="a">
    <li>Messages are for the transaction only: pickup, handover, return, and related details. They are private to the two students involved.</li>
    <li>Do not send abusive, threatening, discriminatory, or unlawful messages, spam, or links to other websites meant to deceive.</li>
    <li>Do not share passwords, handover codes, or payment details.</li>
    <li>Messages cannot be edited or deleted by users. They are deleted automatically 90 days after the transaction ends.</li>
    <li>Administrators do not read private messages. If you are threatened or feel unsafe, contact campus security or the police, and tell us in a report.</li>
  </ul>],
  ['9. Return deadlines and history', <p key="a">The due date starts when the owner accepts the handover code, and equals the number of days approved. Items not returned by the due date are shown as overdue to both students. When the owner confirms a return, BorrowBox records whether it was on time using its own clock. This factual record is visible only to the student concerned and cannot be edited by either student. Repeated or serious lateness may lead to account restrictions.</p>],
  ['10. Prohibited activities', <ul key="a">
    <li>Posting false, misleading, or infringing listings, wanted posts, or photos.</li>
    <li>Harassment, discrimination, threats, or abuse of other users.</li>
    <li>Selling items, charging fees, or asking for deposits through BorrowBox. <Todo>CONFIRM POLICY ON FEES AND DEPOSITS</Todo></li>
    <li>Attempting to access other accounts, guessing handover codes, disrupting the service, using automated tools to send requests, or bypassing security.</li>
  </ul>],
  ['11. Misuse and fraudulent activity', <p key="a">Keeping an item that is not yours to keep, impersonation, creating false accounts, and fraudulent requests are serious violations. We may remove content, restrict or end accounts, and share relevant information with campus authorities or law enforcement where appropriate.</p>],
  ['12. Account suspension and termination', <p key="a">Administrators may suspend or terminate accounts that break these terms. A suspended account is signed out at once and cannot use BorrowBox. You may delete your account at any time from the Account page, unless you have an approved or active loan.</p>],
  ['13. Reporting and moderation', <p key="a">Use "Report this listing" on any listing you believe breaks these terms. Administrators review reports and may remove listings and wanted posts, with a reason recorded. Moderation actions are written to an audit log. Moderation decisions may be reviewed by contacting us.</p>],
  ['14. Disputes between users', <p key="a">BorrowBox is a platform that connects users. Lending agreements are between the owner and the borrower. We are not a party to them and do not inspect, insure, or guarantee any item.</p>],
  ['15. Limitation of liability', <p key="a">To the extent permitted by law, BorrowBox and its operator are not liable for loss, damage, injury, or disputes arising from items lent or borrowed, or for interruptions of the service. The service is provided as available. <Todo>LEGAL REVIEW OF LIABILITY WORDING AND GOVERNING LAW: JURISDICTION</Todo></p>],
  ['16. Changes to these terms', <p key="a">We may update these terms. We will change the effective date and notify users of significant changes. Continuing to use BorrowBox after a change means you accept the updated terms.</p>],
  ['17. Contact', <p key="a">Questions about these terms: <Todo>CONTACT EMAIL</Todo>.</p>],
];

export default function Terms() { return <LegalPage title="Terms and Conditions" sections={sections} />; }
