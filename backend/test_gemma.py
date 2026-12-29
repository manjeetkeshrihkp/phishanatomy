from gemma_client import analyze_text
from models import LinkItem, NormalizedInput


def main() -> None:
    sample = NormalizedInput(
        source="email",
        subject="URGENT: Your PayPal account has been suspended",
        sender_display="PayPal Security",
        sender_address="security-alert@gmail.com",
        reply_to="verify@paypa1-support.xyz",
        links=[
            LinkItem(
                display_text="https://www.paypal.com/verify",
                href="http://paypa1-support.xyz/login",
            )
        ],
        visible_text=(
            "Dear customer, your PayPal account has been temporarily suspended due to "
            "unusual activity. Act now within 24 hours to verify your password and "
            "prevent permanent suspension: http://paypa1-support.xyz/login"
        ),
    )

    result = analyze_text(sample)
    print("\nReturned GemmaResult:")
    print(result.model_dump_json(indent=2))


if __name__ == "__main__":
    main()
