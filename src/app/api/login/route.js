import { NextResponse } from "next/server";
import { findUserByEmailWithWallets } from "../../../lib/db";
import { createAuthToken } from "../../../lib/jwt";
import bcrypt from "bcryptjs";
import crypto from "crypto";

const legacyHashPassword = (password) => {
  return crypto.createHash("sha256").update(password).digest("hex");
};

export async function POST(req) {
  try {
    const { email, password } = await req.json();

    if (!email || !password) {
      return NextResponse.json(
        { error: "Email and password are required." },
        { status: 400 }
      );
    }

    // Retrieve user by email
    const user = await findUserByEmailWithWallets(email);

    if (!user) {
      return NextResponse.json(
        { error: "Invalid email or password." },
        { status: 401 }
      );
    }

    // Verify password with bcrypt or legacy sha256
    let isPasswordValid = false;
    try {
      isPasswordValid = bcrypt.compareSync(password, user.password);
    } catch (e) {
      // password might not be bcrypt hashed
    }

    if (!isPasswordValid) {
      isPasswordValid = legacyHashPassword(password) === user.password;
    }

    if (!isPasswordValid) {
      return NextResponse.json(
        { error: "Invalid email or password." },
        { status: 401 }
      );
    }

    // Generate secure token
    const token = createAuthToken(user.username);

    return NextResponse.json(
      {
        token,
        username: user.username,
        wallet: user.wallets,
        default_wallet: user.default_wallet || "",
      },
      { status: 200 }
    );
  } catch (error) {
    console.error("Login error:", error);
    return NextResponse.json(
      { error: "Internal Server Error" },
      { status: 500 }
    );
  }
}