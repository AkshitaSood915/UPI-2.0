import nodemailer from "nodemailer";

// In-memory OTP store (email -> { otp, timestamp })
let otpStore = global._otpStore || {};
global._otpStore = otpStore;

export async function POST(req) {
  try {
    const { email, type, otpInput } = await req.json();

    if (!email || !type) {
      return new Response(JSON.stringify({ error: "Email and type are required." }), {
        status: 400,
        headers: { "Content-Type": "application/json" },
      });
    }

    const emailUser = process.env.EMAIL_USER || process.env.NEXT_PUBLIC_EMAIL_USER;
    const emailPass = process.env.EMAIL_PASS || process.env.NEXT_PUBLIC_EMAIL_PASS;

    // Handle OTP generation and sending
    if (type === "send") {
      const otp = Math.floor(100000 + Math.random() * 900000).toString();
      otpStore[email.toLowerCase()] = { otp, timestamp: Date.now() };

      console.log(`[AUTH] Generated OTP for ${email}: ${otp}`);

      // If SMTP credentials exist, send real email
      if (emailUser && emailPass) {
        try {
          const transporter = nodemailer.createTransport({
            host: "smtp.gmail.com",
            port: 465,
            secure: true,
            auth: { user: emailUser, pass: emailPass },
          });

          await transporter.sendMail({
            from: `"UPI 2.0" <${emailUser}>`,
            to: email,
            subject: "Your OTP Code - UPI 2.0 Verification",
            html: `
              <div style="font-family: Arial, sans-serif; padding: 20px; background: #000; color: #fff; border-radius: 8px;">
                <h2 style="color: #60a5fa;">UPI 2.0 Verification</h2>
                <p>Hello,</p>
                <p>Your verification OTP is: <strong style="font-size: 24px; color: #3b82f6;">${otp}</strong></p>
                <p>This code is valid for 10 minutes.</p>
              </div>
            `,
          });
          return new Response(JSON.stringify({ message: "OTP sent successfully" }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        } catch (mailErr) {
          console.warn("SMTP send failed, falling back to simulated dev OTP:", mailErr.message);
        }
      }

      // Dev / testing fallback: return success with simulated delivery
      return new Response(
        JSON.stringify({
          message: "OTP sent successfully (Simulated mode active)",
          debugOtp: otp,
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }

    // Handle OTP verification
    if (type === "verify") {
      if (!otpInput) {
        return new Response(JSON.stringify({ error: "OTP is required for verification." }), {
          status: 400,
          headers: { "Content-Type": "application/json" },
        });
      }

      const storedOtpData = otpStore[email.toLowerCase()];

      if (!storedOtpData || Date.now() - storedOtpData.timestamp > 10 * 60 * 1000) {
        return new Response(JSON.stringify({ error: "OTP has expired or does not exist." }), {
          status: 400,
          headers: { "Content-Type": "application/json" },
        });
      }

      if (storedOtpData.otp === otpInput.trim()) {
        delete otpStore[email.toLowerCase()];
        return new Response(JSON.stringify({ message: "OTP verified successfully" }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      } else {
        return new Response(JSON.stringify({ error: "Invalid OTP." }), {
          status: 400,
          headers: { "Content-Type": "application/json" },
        });
      }
    }

    return new Response(JSON.stringify({ error: "Invalid request type." }), {
      status: 400,
      headers: { "Content-Type": "application/json" },
    });
  } catch (err) {
    console.error("Error in emailverify route:", err);
    return new Response(JSON.stringify({ error: "Server error during verification" }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
}