import rclpy
from rclpy.node import Node
from std_msgs.msg import Char


class PublisherNode(Node):
    def __init__(self):
        super().__init__('keyboard_input_publisher')
        self.publisher_ = self.create_publisher(Char, 'led_toggle', 10)
        self.msg_ = Char()

    def publish_char(self, char):
        # std_msgs/Char es un entero de 8 bits, por eso se envia ord(char)
        self.msg_.data = ord(char)
        self.publisher_.publish(self.msg_)
        self.get_logger().info(f'Publicé: {char}')


def main(args=None):
    rclpy.init(args=args)
    node = PublisherNode()

    try:
        while rclpy.ok():
            user_input = input("Ingrese un carácter para enviar (o 'exit' para salir): ")
            if user_input.lower() == 'exit':
                break
            if len(user_input) == 1:
                node.publish_char(user_input)
            else:
                print("Por favor, ingrese un solo carácter.")
    except KeyboardInterrupt:
        pass
    finally:
        node.destroy_node()
        rclpy.shutdown()


if __name__ == '__main__':
    main()
