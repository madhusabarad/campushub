const BREVO_API_URL = 'https://api.brevo.com/v3/smtp/email';

/**
 * Send a 6-digit password reset OTP via the Brevo transactional email HTTPS API.
 * Never logs or exposes the API key or OTP value.
 */
async function sendPasswordResetOtp({ email, name, otp }) {
  const apiKey = process.env.BREVO_API_KEY;
  const senderEmail = process.env.EMAIL_FROM;
  const senderName = process.env.EMAIL_FROM_NAME || 'CampusHub';

  if (!apiKey || !senderEmail) {
    throw new Error('Email service configuration is missing.');
  }

  const recipientName = name || 'CampusHub User';
  const htmlContent = `
    <div style="font-family: Arial, sans-serif; max-width: 520px; margin: 0 auto; padding: 24px; color: #3f2720;">
      <h2 style="color: #7b1e1e; margin-bottom: 12px;">CampusHub Password Reset</h2>
      <p>Hi ${recipientName},</p>
      <p>Use the 6-digit verification code below to reset your CampusHub password. This code expires in <strong>10 minutes</strong>.</p>
      <div style="margin: 24px 0; padding: 16px; background: #f7f0e6; border: 1px solid #eadfd2; border-radius: 10px; text-align: center;">
        <span style="font-size: 28px; font-weight: 700; letter-spacing: 6px; color: #7b1e1e;">${otp}</span>
      </div>
      <p style="font-size: 13px; color: #766d63;">If you did not request a password reset, you can safely ignore this email.</p>
    </div>
  `.trim();

  const textContent = `Hi ${recipientName},\n\nYour CampusHub password reset code is: ${otp}\n\nThis code expires in 10 minutes. If you did not request a password reset, please ignore this email.`;

  const response = await fetch(BREVO_API_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      'api-key': apiKey,
    },
    body: JSON.stringify({
      sender: { name: senderName, email: senderEmail },
      to: [{ email, name: recipientName }],
      subject: 'Your CampusHub Password Reset Code',
      htmlContent,
      textContent,
    }),
  });

  if (!response.ok) {
    throw new Error(`Email provider rejected request (${response.status}).`);
  }

  return true;
}

module.exports = {
  sendPasswordResetOtp,
  BREVO_API_URL,
};
